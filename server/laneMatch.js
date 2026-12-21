// Turns the first ten minutes of a replay (parser/LaneWards.java) into the fields of a parsed OpenDota match
// that positions.js, wards.js and gameWards.js read. That way both sources go through the same code.
import { sideOf } from './positions.js';

export const LANE_END = 600;
const MID_WIDTH = 24; // how far x and y may differ in mid lane, which runs along the diagonal
const BASE = 96; // both coordinates below this are the Radiant base, and mirrored for Dire

const BOTTOM = 1;
const MID = 2;
const TOP = 3;

function laneAt(x, y) {
  if (Math.max(x, y) < BASE || Math.min(x, y) > 256 - BASE) return null;
  if (Math.abs(x - y) <= MID_WIDTH) return MID;
  return x > y ? BOTTOM : TOP;
}

/** 1 safe lane, 2 mid, 3 off lane. */
const laneRole = (lane, side) => (lane === MID ? 2 : (lane === BOTTOM) === (side === 'radiant') ? 1 : 3);

/** `match` is the unparsed match, for the players and heroes. Returns null if the replay does not fit it. */
export function laneMatch(match, csv) {
  const rows = csv.trim().split(/\r?\n/).map((line) => line.split(','));
  const players = [...match.players].sort((a, b) => a.player_slot - b.player_slot);
  if (players.length !== 10 || rows.filter(([type]) => type === 'hits').length !== 10) return null;

  const seconds = players.map(() => ({ [BOTTOM]: 0, [MID]: 0, [TOP]: 0 }));
  const hits = [];
  const logs = players.map(() => ({ observer: [], sentry: [] }));
  for (const [type, ...row] of rows) {
    if (type === 'hits') hits[row[0]] = Number(row[1]);
    if (type === 'position') {
      const lane = laneAt(Number(row[2]), Number(row[3]));
      if (lane) seconds[row[1]][lane]++;
    }
    if (type === 'ward') {
      const [kind, slot, x, y, z, time] = row;
      logs[slot]?.[kind].push({ x: Number(x), y: Number(y), z: Number(z), time: Number(time) });
    }
  }

  return {
    match_id: match.match_id,
    duration: LANE_END, // nothing is known about the time after that
    laneOnly: true,
    players: players.map((p, i) => {
      const lane = [BOTTOM, MID, TOP].reduce((best, l) => (seconds[i][l] > seconds[i][best] ? l : best));
      return {
        account_id: p.account_id ?? null,
        player_slot: p.player_slot,
        hero_id: p.hero_id,
        lane,
        lane_role: laneRole(lane, sideOf(p.player_slot)),
        lh_t: Array(11).fill(hits[i]), // only minute 10 is used
        obs_log: logs[i].observer,
        sen_log: logs[i].sentry,
      };
    }),
  };
}
