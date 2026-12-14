// Wards of one player in a parsed OpenDota match. Coordinates match the replay parser's (64 to 192).
import { matchPositions, sideOf } from './positions.js';

const LIFETIME = { observer: 360, sentry: 420 };

export function wardsOf(match, player, position = matchPositions(match).get(player.player_slot) ?? null) {
  const read = (kind, placed, left) =>
    (placed ?? []).map((ward) => {
      const removedAt = left?.find((l) => l.ehandle === ward.ehandle)?.time ?? null;
      return {
        matchId: match.match_id,
        accountId: player.account_id,
        side: sideOf(player.player_slot),
        heroId: player.hero_id,
        position,
        kind,
        x: ward.x,
        y: ward.y,
        z: ward.z ?? null,
        placedAt: ward.time,
        removedAt,
        // The log names an "attacker" even when a ward runs out, so its lifetime decides.
        dewarded: removedAt === null ? null : removedAt - ward.time < LIFETIME[kind] - 2,
      };
    });
  return [
    ...read('observer', player.obs_log, player.obs_left_log),
    ...read('sentry', player.sen_log, player.sen_left_log),
  ];
}
