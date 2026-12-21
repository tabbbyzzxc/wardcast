const STEAM_ID_BASE = 76561197960265728n;
const RADIANT = 2;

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

/** The match a GetRealtimeStats answer is about, or null if it does not say. */
export function matchIdOf({ match }) {
  const id = match?.matchid ?? match?.match_id;
  return id ? String(id) : null;
}

/**
 * The enemies of `accountId`, and the heroes on their own team, from a GetRealtimeStats answer.
 * Returns null until all ten heroes are picked, so nothing is shown during the draft.
 */
export function lineupOf(stats, accountId) {
  const players = (stats.teams ?? []).flatMap((team) => team.players ?? []);
  if (players.length !== 10 || players.some((p) => !p.heroid)) return null;
  const me = players.find((p) => p.accountid === accountId);
  if (!me) return null;

  return {
    side: me.team === RADIANT ? 'dire' : 'radiant', // the enemies' side
    enemies: players
      .filter((p) => p.team !== me.team)
      .map((p) => ({ accountId: p.accountid || null, heroId: p.heroid, name: p.name })),
    allies: players.filter((p) => p.team === me.team).map((p) => ({ heroId: p.heroid })),
  };
}
