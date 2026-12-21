export type GameRecord = { won: number; played: number };
export type Winrates = { hidden: boolean; recent: GameRecord | null; hero: GameRecord | null; heroRecent: GameRecord | null };

const ENOUGH_FOR_PERCENT = 10;

/** A percentage of a few games looks more certain than it is, so it is left out. */
export function formatRecord({ won, played }: GameRecord): string {
  if (played === 0) return 'no games';
  const percent = played >= ENOUGH_FOR_PERCENT ? ` (${Math.round((100 * won) / played)}%)` : '';
  return `won ${won} of ${played}${percent}`;
}
