// Turns a player's wards from many games into usual spots, for any part of the game.
import { LANE_END, LIFETIME, type Position, type Spot, type WardKind } from './wards.ts';

export type Ward = { kind: WardKind; x: number; y: number; placedAt: number };
/** One finished game, from the server. All games of a player are on one side. For a support they are 4 and 5 games. */
export type GameWards = { matchId: number; duration: number; laneOnly?: boolean; position: Position; opponent: number | null; openedMid: boolean; wards: Ward[] };
/** Seconds of game time. The start is included, the end is not. */
export type Period = { from: number; to: number };
export type Filter = 'hero' | 'attack' | 'position';

const MIN_GAMES = 3;
const PLACE_RADIUS = 4; // map units
const SAME_HABIT = 180; // a longer pause between wards in one place makes them separate habits
const MID_RADIUS = 22; // as in server/gameWards.js
const EARLY_END = 300;

/**
 * The games against the same hero, or else against the same attack type, or else all of them:
 * the strictest filter with enough games.
 */
export function matchupGames(games: GameWards[], opponent: number | null, attackOf: (hero: number) => string | undefined) {
  const attack = opponent === null ? undefined : attackOf(opponent);
  const options: { filter: Filter; games: GameWards[] }[] = [
    { filter: 'hero', games: opponent === null ? [] : games.filter((g) => g.opponent === opponent) },
    { filter: 'attack', games: attack ? games.filter((g) => g.opponent !== null && attackOf(g.opponent) === attack) : [] },
  ];
  return options.find((o) => o.games.length >= MIN_GAMES) ?? { filter: 'position' as const, games };
}

export type Phase = 'lane' | 'later';

/**
 * The games that say something about a part of the match, with only the wards of that part. In the lane a 4 and
 * a 5 ward differently, so it takes games in the same position. Later the player matters, not which support it was.
 */
export function phaseGames(games: GameWards[], phase: Phase, position: Position): GameWards[] {
  const fits = phase === 'lane' ? games.filter((g) => g.position === position) : games.filter((g) => !g.laneOnly);
  return fits.map((g) => ({ ...g, wards: g.wards.filter((w) => w.placedAt < LANE_END === (phase === 'lane')) }));
}

type PlacedWard = Ward & { matchId: number };
const distance = (a: Ward, b: Ward) => Math.hypot(a.x - b.x, a.y - b.y);

/**
 * Groups wards of one kind that stand close together, whatever the time. The most crowded place goes first.
 * This is the slow part and does not depend on the period, so moving the slider does not repeat it.
 */
export function findPlaces(games: GameWards[]): PlacedWard[][] {
  const all = games.flatMap((g) => g.wards.map((w) => ({ ...w, matchId: g.matchId })));
  return (['observer', 'sentry'] as const).flatMap((kind) => {
    const wards = all.filter((w) => w.kind === kind);
    const near = wards.map((a) => wards.flatMap((b, i) => (distance(a, b) <= PLACE_RADIUS ? [i] : [])));
    const free = new Set(wards.keys());
    const places: PlacedWard[][] = [];
    while (free.size > 0) {
      let best: number[] = [];
      for (const i of free) {
        const members = near[i].filter((j) => free.has(j));
        if (members.length > best.length) best = members;
      }
      best.forEach((i) => free.delete(i));
      places.push(best.map((i) => wards[i]));
    }
    return places;
  });
}

const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;
const round = (value: number) => Math.round(value * 10) / 10;

function median(sorted: number[]) {
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle] : Math.round((sorted[middle - 1] + sorted[middle]) / 2);
}

/** The spots used in the period, most games first. */
export function spotsIn(places: PlacedWard[][], games: GameWards[], { from, to }: Period): Spot[] {
  return places
    .flatMap((place) => splitByTime(place.filter((w) => w.placedAt >= from && w.placedAt < to)))
    .map((wards): Spot => {
      const times = wards.map((w) => w.placedAt);
      const usualTime = median(times);
      const x = round(mean(wards.map((w) => w.x)));
      const y = round(mean(wards.map((w) => w.y)));
      const used = new Set(wards.map((w) => w.matchId));
      return {
        x, y, kind: wards[0].kind, times, usualTime,
        mid: wards[0].kind === 'observer' && Math.hypot(x - 128, y - 128) <= MID_RADIUS,
        games: used.size,
        // A game that was already over says nothing about this spot.
        of: games.filter((g) => g.duration >= usualTime || used.has(g.matchId)).length,
      };
    })
    .sort((a, b) => b.games - a.games || a.usualTime - b.usualTime);
}

/** One place can be warded before the horn and again at 7:00. Together their usual time would mean nothing. */
function splitByTime(wards: PlacedWard[]): PlacedWard[][] {
  const groups: PlacedWard[][] = [];
  for (const ward of [...wards].sort((a, b) => a.placedAt - b.placedAt)) {
    const last = groups[groups.length - 1];
    if (last && ward.placedAt - last[last.length - 1].placedAt <= SAME_HABIT) last.push(ward);
    else groups.push([ward]);
  }
  return groups;
}

const MOST_SPOTS = 6;
const MOST_SENTRIES = 3;

/**
 * The spots worth a line in the list, in time order. `spots` come with the most games first.
 * Lane observers are listed even if used once: they vary a lot, and the count is shown. Both halves of the
 * lane phase get a share. Any mid observer of another position is listed too, as it is easy to miss.
 * After the lane there are many more wards, so only spots used at least twice are listed. The carry is the
 * exception: observers after 10:00 in only 22 of 204 games, so each one counts.
 */
export function listedSpots(spots: Spot[], position: Position): { observers: Spot[]; sentries: Spot[] } {
  const observers = spots.filter((s) => s.kind === 'observer');
  const early = observers.filter((s) => s.usualTime < EARLY_END);
  const laning = observers.filter((s) => s.usualTime >= EARLY_END && s.usualTime < LANE_END);
  const later = observers.filter((s) => s.usualTime >= LANE_END && (s.games > 1 || position === 1));
  const parts = [early, laning, later].filter((part) => part.length > 0);
  const listed = parts.flatMap((part) => part.slice(0, Math.floor(MOST_SPOTS / parts.length)));
  const supportMid = observers.filter((s) => s.mid && position !== 2 && s.usualTime < LANE_END && !listed.includes(s));
  const byTime = (a: Spot, b: Spot) => a.usualTime - b.usualTime;
  return {
    observers: [...listed, ...supportMid].sort(byTime),
    sentries: spots.filter((s) => s.kind === 'sentry' && s.games > 1).slice(0, MOST_SENTRIES).sort(byTime),
  };
}

/** Whether a ward in this spot is usually still to come, standing or gone at `clock`. */
export function wardState({ kind, times }: Pick<Spot, 'kind' | 'times'>, clock: number): 'later' | 'up' | 'gone' {
  const up = times.filter((t) => t <= clock && clock <= t + LIFETIME[kind]).length;
  if (up * 2 >= times.length) return 'up';
  return times.filter((t) => t > clock).length * 2 >= times.length ? 'later' : 'gone';
}
