// What one finished match says about a player's wards. The app turns these into habits (src/lib/wardHabits.ts).
import { farmAt10, matchPositions, sideOf } from './positions.js';
import { wardsOf } from './wards.js';

const LANE_END = 600;
const MID_RADIUS = 22; // around 128,128. Few lane wards are 16 to 40 units away, so the exact value matters little

/** Returns null if the player was not in the match or it has no ward logs. */
export function gameWards(match, accountId) {
  const player = match.players.find((p) => p.account_id === accountId);
  if (!player || !Array.isArray(player.obs_log) || !Array.isArray(player.sen_log)) return null;
  const positions = matchPositions(match);
  const position = positions.get(player.player_slot) ?? null;
  const firstMid = match.players
    .filter((p) => sideOf(p.player_slot) === sideOf(player.player_slot))
    .flatMap((p) => wardsOf(match, p, null).filter(isMidObserver).map((w) => ({ at: w.placedAt, player: p })))
    .sort((a, b) => a.at - b.at)[0];
  return {
    matchId: match.match_id,
    duration: match.duration,
    /** Read from a replay up to 10:00, so it says nothing about later wards. */
    laneOnly: match.laneOnly ?? false,
    side: sideOf(player.player_slot),
    position,
    opponent: laneOpponent(match, player, position, positions),
    /** Whether this player placed their team's first mid observer, in the lane phase. */
    openedMid: firstMid?.player === player && firstMid.at < LANE_END,
    wards: wardsOf(match, player, position).map(({ kind, x, y, placedAt }) => ({ kind, x, y, placedAt })),
  };
}

const isMidObserver = (w) => w.kind === 'observer' && Math.hypot(w.x - 128, w.y - 128) <= MID_RADIUS;

/** Hero ID of the enemy mid for a mid, or of the enemy core in the same lane for anyone else. */
function laneOpponent(match, player, position, positions) {
  const enemies = match.players.filter((p) => sideOf(p.player_slot) !== sideOf(player.player_slot));
  if (position === 2) return enemies.find((p) => positions.get(p.player_slot) === 2)?.hero_id ?? null;
  const sameLane = enemies.filter((p) => p.lane === player.lane).sort((a, b) => farmAt10(b) - farmAt10(a));
  return sameLane[0]?.hero_id ?? null;
}
