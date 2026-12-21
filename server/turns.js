// Decides which friend the bot asks about next, so that no turn is spent on someone who is not in a match.
const RECHECK_MS = 2 * 60_000; // the lineup is known, but a new match may have started
const UNSEEN_MS = 5 * 60_000; // Steam does not show them in Dota, but they may be invisible or hide their games

/** How long to wait between questions about this friend, or null to not ask at all. */
function plan({ game, inDota, lineup }) {
  if (game && !game.playing) return null;
  if (game && lineup?.matchId && lineup.matchId === String(game.matchId)) return null;
  if (game && (!lineup || lineup.matchId)) return { urgent: true, wait: 0 };
  if (lineup) return { urgent: false, wait: RECHECK_MS };
  return game || inDota ? { urgent: true, wait: 0 } : { urgent: false, wait: UNSEEN_MS };
}

/**
 * Each friend is `{ id, game, inDota, lineup, askedAt }`: `game` comes from `gameOf`, `lineup` is what the bot
 * found last and `askedAt` is 0 if never asked. Returns the ID of the friend to ask about, or null.
 */
export function nextToAsk(friends, now) {
  const due = friends
    .map((friend) => ({ ...friend, plan: plan(friend) }))
    .filter((f) => f.plan && now - f.askedAt >= f.plan.wait)
    .sort((a, b) => Number(b.plan.urgent) - Number(a.plan.urgent) || a.askedAt - b.askedAt);
  return due[0]?.id ?? null;
}

/** Hides a lineup once the player's own game says that the match is over, or that it is another one. */
export function isCurrent(lineup, game) {
  if (!game) return true;
  return game.playing && (!lineup.matchId || !game.matchId || lineup.matchId === String(game.matchId));
}
