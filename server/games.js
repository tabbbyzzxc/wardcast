// The latest Game State Integration data of each user.
const FRESH_MS = 60_000; // Dota sends a heartbeat every 30 s

// Valve does not want bans based on match history, so enemies stay hidden during the draft.
const DRAFT = ['WAIT_FOR_PLAYERS_TO_LOAD', 'CUSTOM_GAME_SETUP', 'PLAYER_DRAFT', 'HERO_SELECTION'];
const OVER = ['POST_GAME', 'DISCONNECT'];
const isOneOf = (names, gameState) => names.some((name) => gameState === `DOTA_GAMERULES_STATE_${name}`);

export function readGsi(data, now = Date.now()) {
  const { map = {}, player = {}, hero = {} } = data;
  return {
    steamId: player.steamid ?? null,
    accountId: player.accountid ?? null,
    matchId: map.matchid ?? null,
    gameState: map.game_state ?? null,
    clockTime: map.clock_time ?? null,
    team: player.team_name ?? null,
    hero: hero.name?.replace('npc_dota_hero_', '') ?? null,
    receivedAt: now,
  };
}

export function createGames(now = Date.now) {
  const states = new Map(); // user key -> { user, state }
  const isFresh = (state) => now() - state.receivedAt < FRESH_MS;

  return {
    receive: (user, data) => void states.set(user.key, { user, state: readGsi(data, now()) }),
    state: (user) => states.get(user.key)?.state ?? null,

    drafting(user) {
      const state = this.state(user);
      return state !== null && isFresh(state) && isOneOf(DRAFT, state.gameState);
    },

    /**
     * What this player's own game says: `playing` is true from the end of the draft to the end of the match.
     * Returns null if their game is not sending anything. Data sent with another user's key is ignored.
     */
    gameOf(accountId) {
      const own = [...states.values()].filter(
        ({ user, state }) =>
          String(state.accountId) === String(accountId) &&
          (user.accountId === null || user.accountId === accountId) &&
          isFresh(state),
      );
      const state = own.sort((a, b) => b.state.receivedAt - a.state.receivedAt)[0]?.state;
      if (!state) return null;
      const playing = state.gameState !== null && !isOneOf([...DRAFT, ...OVER], state.gameState);
      return { playing, matchId: state.matchId };
    },
  };
}
