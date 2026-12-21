import type { GameWards } from './wardHabits.ts';

export type Side = 'radiant' | 'dire';
export type Position = 1 | 2 | 3 | 4 | 5;

export type LineupPlayer = { heroId: number; position?: Position; confidence?: number };
export type Enemy = LineupPlayer & { accountId: number | null; name: string };
/** `side` is the enemies' side, `allies` are the heroes of the bot user's own team. */
export type Lineup = { side: Side; enemies: Enemy[]; allies: LineupPlayer[] };

export type WardKind = 'observer' | 'sentry';
export type Spot = {
  x: number;
  y: number;
  kind: WardKind;
  /** An observer around the middle of mid lane. */
  mid: boolean;
  games: number;
  /** Games that lasted long enough to have a ward here. */
  of: number;
  /** When each ward was placed, earliest first. */
  times: number[];
  usualTime: number;
};

export type WardsResult = {
  games: GameWards[];
  loaded: number;
  total: number;
  /** Replays being read to add more lane games, if any. */
  replays: { read: number; total: number } | null;
  failed: number;
  hidden: boolean;
  loading: boolean;
  error: string | null;
};

export const LANE_END = 600;
export const LIFETIME: Record<WardKind, number> = { observer: 360, sentry: 420 };

/** The positions whose wards are shown. */
export const WARDERS: Position[] = [2, 4, 5, 1];
/** The carry rarely wards in the lane (observers in 12 of 204 games), so the carry's wards count from 10:00. */
export const wardsFrom = (position: Position) => (position === 1 ? LANE_END : -Infinity);

/** Gives `index` a new position. Whoever had it takes the old one, so every position stays used once. */
export function swapPosition(positions: Position[], index: number, position: Position): Position[] {
  return positions.map((p, i) => (i === index ? position : p === position ? positions[index] : p));
}

const FACES: Partial<Record<Position, Position>> = { 2: 2, 4: 1, 5: 3 };

/** The hero on the other team that this position usually lanes against. */
export function likelyOpponent(position: Position, team: LineupPlayer[]): number | null {
  return team.find((p) => p.position === FACES[position])?.heroId ?? null;
}

export function formatClock(seconds: number) {
  const s = Math.abs(seconds);
  return `${seconds < 0 ? '-' : ''}${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** The usual time of a spot, or the whole range if it varies too much for one time to mean anything. */
export function formatTimes({ times, usualTime }: Pick<Spot, 'times' | 'usualTime'>) {
  const [first, last] = [times[0], times[times.length - 1]];
  return last - first <= 240 ? formatClock(usualTime) : `${formatClock(first)}–${formatClock(last)}`;
}
