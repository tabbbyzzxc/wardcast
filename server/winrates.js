// How often a player wins: in their last games, and on the hero they picked.
import { LIST_LENGTH } from './opendota.js';
import { sideOf } from './positions.js';

const RECENT_GAMES = 10;

/** `list` is the player's match list, newest first. Games without a result are left out. */
export function recentGames(list) {
  const last = list.filter((m) => typeof m.radiant_win === 'boolean').slice(0, RECENT_GAMES);
  return { won: last.filter((m) => m.radiant_win === (sideOf(m.player_slot) === 'radiant')).length, played: last.length };
}

/** The last games on the hero. Another request is only needed if the match list does not go back far enough. */
async function recentHeroGames(openDota, list, accountId, heroId) {
  const listed = list.filter((m) => m.hero_id === heroId);
  const enough = listed.length >= RECENT_GAMES || list.length < LIST_LENGTH;
  return recentGames(enough ? listed : await openDota.heroMatches(accountId, heroId, RECENT_GAMES));
}

/** `hero` and `heroRecent` are null without a hero, or if OpenDota did not give them. The rest is still worth showing. */
export async function winrates(openDota, accountId, heroId) {
  const list = await openDota.playerMatches(accountId, { urgent: true });
  if (list.length === 0) return { hidden: true, recent: null, hero: null, heroRecent: null };
  const [total, heroRecent] = heroId
    ? await Promise.all([
        openDota.heroResults(accountId, heroId).catch(() => null),
        recentHeroGames(openDota, list, accountId, heroId).catch(() => null),
      ])
    : [null, null];
  return {
    hidden: false,
    recent: recentGames(list),
    hero: total && { won: total.win, played: total.win + total.lose },
    heroRecent,
  };
}
