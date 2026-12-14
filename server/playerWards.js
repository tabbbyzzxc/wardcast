// Loads the games behind a player's ward habits. Answers at once with what it has, and fills in the rest.
import { gameWards } from './gameWards.js';
import { listedPosition, sideOf } from './positions.js';

const WANTED_GAMES = 20;
const FIRST_GAMES = 10; // loaded ahead of everything else; the rest only make the picture fuller
const MAX_AGE = 120 * 86400; // older games may be on a different map
const JOB_TTL = 10 * 60_000;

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

export function createPlayerWards(openDota) {
  const jobs = new Map();

  function start(accountId, query) {
    const job = { at: Date.now(), games: [], total: 0, failed: 0, hidden: false, loading: true, error: null };
    const load = async () => {
      const list = await openDota.playerMatches(accountId, { urgent: true });
      job.hidden = list.length === 0;
      const ids = pickGames(list, query);
      job.total = ids.length;
      await Promise.all(
        ids.map(async (id, i) => {
          try {
            const game = gameWards(await openDota.match(id, { urgent: i < FIRST_GAMES }), accountId);
            if (game) job.games.push(game);
            else job.failed++;
          } catch {
            job.failed++;
          }
        }),
      );
    };
    load()
      .catch((error) => (job.error = error.userMessage ?? 'Could not load the matches.'))
      .finally(() => (job.loading = false));
    return job;
  }

  return function playerWards(accountId, query) {
    for (const [key, job] of jobs) if (!job.loading && Date.now() - job.at > JOB_TTL) jobs.delete(key);

    const key = [accountId, query.side, query.position, query.opponent].join(':');
    let job = jobs.get(key);
    // A job with errors is tried again after a minute.
    if (!job || (!job.loading && (job.error || job.failed) && Date.now() - job.at > 60_000)) {
      job = start(accountId, query);
      jobs.set(key, job);
    }
    const { total, failed, hidden, loading, error } = job;
    // The match list only gives an estimate of the position, so check it against the match itself.
    const games = job.games.filter((g) => g.side === query.side && g.position === query.position);
    return { games, loaded: job.games.length, total, failed, hidden, loading, error };
  };
}
