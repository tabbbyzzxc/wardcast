// The part of the game shown on the map: it follows the game clock, or the user chooses it.
import type { Period } from './wardHabits.ts';

export type Minutes = readonly [from: number, to: number];
export type Choice = 'now' | Minutes;

/** The buttons above the slider. Each is as wide as its part of the slider. */
export const SEGMENTS: Minutes[] = [[0, 5], [5, 10], [10, 25], [25, 35], [35, 50]];
export const LANE: Minutes = [0, 10];
export const LAST_MINUTE = 50;

const LOOK_BACK = 420; // the longest a ward lives
const LOOK_AHEAD = 120;

/** 0 includes wards placed before the horn, and 50 everything after it. */
export function toPeriod([from, to]: Minutes): Period {
  return { from: from === 0 ? -Infinity : from * 60, to: to === LAST_MINUTE ? Infinity : to * 60 };
}

/** Wards that can stand at `clock`, and those placed soon after. */
export const nowPeriod = (clock: number): Period => ({ from: clock - LOOK_BACK, to: clock + LOOK_AHEAD });

/** Where the slider stands for a period that follows the clock. */
export function toMinutes({ from, to }: Period): Minutes {
  const minute = (seconds: number) => Math.min(LAST_MINUTE, Math.max(0, seconds / 60));
  return [Math.floor(minute(from)), Math.ceil(minute(to))];
}
