// Loads the games behind a player's ward habits. Answers at once with what it has, and fills in the rest.
import { gameWards } from './gameWards.js';
import { listedPosition, sideOf } from './positions.js';

const WANTED_GAMES = 20;
const FIRST_GAMES = 10; // loaded ahead of everything else; the rest only make the picture fuller
const MAX_AGE = 120 * 86400; // older games may be on a different map
const JOB_TTL = 10 * 60_000;
const ENOUGH_GAMES = 10; // replays are only read below this
const MAX_REPLAYS = 10; // per player, as some turn out to be another position
const MAX_MISSES = 4; // replays without one fitting game: the player hardly ever has this position
const REPLAY_AGE = 13 * 86400; // Valve deletes replays after about two weeks
const LEFT_MS = 30_000; // the app asks twice a second while loading, so after this nobody is waiting
const SUPPORT_HITS = 3.5; // as in server/positions.js
const MID_SHARE = 0.2; // of a hero's games, below which a core is probably not mid

/** After the lane a support wards much the same as a 4 and as a 5, so those games count together. */
const otherSupport = (position) => ({ 4: 5, 5: 4 })[position] ?? null;

/** Parsed games in this position and side. Games against the same hero first, then the newest. */
export function pickGames(list, { side, position, opponent }, now = Date.now() / 1000) {
  const enemyPicked = (m) =>
    Object.entries(m.heroes ?? {}).some(([slot, p]) => p.hero_id === opponent && sideOf(Number(slot)) !== side);
  const fits = list.filter(
    (m) => sideOf(m.player_slot) === side && listedPosition(m) === position && now - m.start_time < MAX_AGE,
  );
  const same = opponent ? fits.filter(enemyPicked) : [];
  return [...same, ...fits.filter((m) => !same.includes(m))].slice(0, WANTED_GAMES).map((m) => m.match_id);
}

/**
 * Unparsed matches that may be in this position and side. The match list has no lanes for them, only the farm,
 * so a support may turn out to be the other support. `laneRoles` is games per hero and lane.
 */
export function pickReplays(list, { side, position, opponent }, laneRoles, now = Date.now() / 1000) {
  if (![2, 4, 5].includes(position)) return []; // the carry's wards count from 10:00, where these replays stop
  const midShare = (hero) => {
    const lanes = laneRoles[hero];
    return lanes ? lanes[2] / (lanes[1] + lanes[2] + lanes[3] || 1) : 0;
  };
  const enemyPicked = (m) =>
    Object.entries(m.heroes ?? {}).some(([slot, p]) => p.hero_id === opponent && sideOf(Number(slot)) !== side);
  const fits = list.filter((m) => {
    if (m.version != null || sideOf(m.player_slot) !== side || now - m.start_time > REPLAY_AGE || m.duration < 900) return false;
    const support = m.last_hits / (m.duration / 60) < SUPPORT_HITS;
    return position === 2 ? !support && midShare(m.hero_id) >= MID_SHARE : support;
  });
  const same = opponent ? fits.filter(enemyPicked) : [];
  return [...same, ...fits.filter((m) => !same.includes(m))].slice(0, MAX_REPLAYS).map((m) => m.match_id);
}

/** The match list only gives an estimate of the position, so it is checked against the match itself. */
const usable = (job, { side, position }) =>
  job.games.filter((g) => g.side === side && (g.position === position || g.position === otherSupport(position)));

/** The games for the lane, where a 4 and a 5 ward differently. */
const matching = (job, { side, position }) => job.games.filter((g) => g.side === side && g.position === position);

/** `laneReplay(matchId, { wanted })` reads a replay, see laneReplays.js. Without it only parsed matches are used. */
export function createPlayerWards(openDota, laneReplay = null) {
  const jobs = new Map();

  function start(accountId, query) {
    const job = { at: Date.now(), games: [], loaded: 0, total: 0, failed: 0, replays: null, askedAt: Date.now(), hidden: false, loading: true, error: null };
    const load = async () => {
      const list = await openDota.playerMatches(accountId, { urgent: true });
      job.hidden = list.length === 0;
      const ids = pickGames(list, query);
      const other = otherSupport(query.position);
      const more = other ? pickGames(list, { ...query, position: other, opponent: null }).slice(0, WANTED_GAMES - ids.length) : [];
      job.total = ids.length + more.length;
      // The lane matters most, so its games and replays do not wait for the other ones.
      await Promise.all([
        addParsed(ids, FIRST_GAMES).then(() => laneReplay && addReplays(list)),
        addParsed(more, 0),
      ]);
    };

    const addParsed = (ids, urgent) =>
      Promise.all(
        ids.map(async (id, i) => {
          try {
            const game = gameWards(await openDota.match(id, { urgent: i < urgent }), accountId);
            if (!game) return void job.failed++;
            job.games.push(game);
            job.loaded++;
          } catch {
            job.failed++;
          }
        }),
      );

    // One after another, so that the enemies take turns and it stops as soon as there are enough games.
    async function addReplays(list) {
      const ids = pickReplays(list, query, await openDota.laneRoles().catch(() => ({})));
      const wanted = () => Date.now() - job.askedAt < LEFT_MS;
      const parsed = matching(job, query).length;
      for (const [i, id] of ids.entries()) {
        const found = matching(job, query).length;
        if (found >= ENOUGH_GAMES || (i >= MAX_MISSES && found === parsed)) break;
        if (!wanted()) return void (job.left = true);
        job.replays = { read: i, total: ids.length };
        const match = await laneReplay(id, { wanted }).catch(() => null); // expired replays are normal
        const game = match && gameWards(match, accountId);
        if (game) job.games.push(game);
      }
    }

    load()
      .catch((error) => (job.error = error.userMessage ?? 'Could not load the matches.'))
      .finally(() => {
        job.loading = false;
        job.replays = null;
      });
    return job;
  }

  return function playerWards(accountId, query) {
    for (const [key, job] of jobs) if (!job.loading && Date.now() - job.at > JOB_TTL) jobs.delete(key);

    const key = [accountId, query.side, query.position, query.opponent].join(':');
    let job = jobs.get(key);
    // A job with errors is tried again after a minute.
    if (!job || (!job.loading && (job.left || ((job.error || job.failed) && Date.now() - job.at > 60_000)))) {
      job = start(accountId, query);
      jobs.set(key, job);
    }
    job.askedAt = Date.now();
    const { loaded, total, replays, failed, hidden, loading, error } = job;
    return { games: usable(job, query), loaded, total, replays, failed, hidden, loading, error };
  };
}
