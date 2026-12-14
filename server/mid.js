// How long a player spent in mid around the minute 4 and 6 runes, from replay positions.
const WINDOWS = [
  { minute: 4, from: 210, to: 270 },
  { minute: 6, from: 330, to: 390 },
];
const MID_RADIUS = 32; // map coordinates run from about 64 to 192, centred on 128,128

/** `csv` lines are second,slot,steamId,hero,x,y. Returns null if the player is not in them. */
export function midTime(csv, accountId) {
  const steamId = String(76561197960265728n + BigInt(accountId));
  const mine = [];
  for (const line of csv.split('\n')) {
    const [second, , id, , x, y] = line.trim().split(',');
    if (id === steamId) mine.push({ second: Number(second), x: Number(x), y: Number(y) });
  }
  if (mine.length === 0) return null;

  return WINDOWS.map(({ minute, from, to }) => ({
    minute,
    seconds: mine.filter(
      (p) => p.second >= from && p.second <= to && Math.hypot(p.x - 128, p.y - 128) <= MID_RADIUS,
    ).length,
  }));
}
