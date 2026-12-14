const STEAM_ID_BASE = 76561197960265728n;

/** BOT_WHITELIST: Friend IDs or 64-bit Steam IDs, comma separated. Returns 64-bit Steam IDs. */
export function parseWhitelist(text = '') {
  const ids = text
    .split(',')
    .map((id) => id.trim())
    .filter((id) => /^\d{1,17}$/.test(id))
    .map((id) => String(BigInt(id) > STEAM_ID_BASE ? BigInt(id) : STEAM_ID_BASE + BigInt(id)));
  return new Set(ids);
}

export const toAccountId = (steamId) => Number(BigInt(steamId) - STEAM_ID_BASE);

/**
 * The enemies of `accountId` from a GetRealtimeStats answer.
 * Returns null until all ten heroes are picked, so nothing is shown during the draft.
 */
export function enemiesOf(stats, accountId) {
  const players = (stats.teams ?? []).flatMap((team) => team.players ?? []);
  if (players.length !== 10 || players.some((p) => !p.heroid)) return null;
  const me = players.find((p) => p.accountid === accountId);
  if (!me) return null;

  return players
    .filter((p) => p.team !== me.team)
    .map((p) => ({ accountId: p.accountid || null, heroId: p.heroid, name: p.name }));
}
