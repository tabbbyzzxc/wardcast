import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gameWards } from '../server/gameWards.js';
import { pickGames } from '../server/playerWards.js';

const player = (slot, hero_id, lane, lane_role, hits, extra) => ({
  account_id: slot, player_slot: slot, hero_id, lane, lane_role, lh_t: Array(11).fill(hits), obs_log: [], sen_log: [], ...extra,
});

test('reads the wards of the whole game and the lane opponent', () => {
  const obs = (time) => ({ time, ehandle: time, x: 100, y: 110, z: 129 });
  const players = [
    player(1, 1, 1, 1, 60), player(2, 2, 2, 2, 50), player(3, 3, 3, 3, 40), player(4, 4, 3, 3, 9),
    player(5, 5, 1, 1, 4, { obs_log: [obs(-5), obs(1700)] }),
    player(128, 11, 3, 1, 60), player(129, 12, 2, 2, 50), player(130, 13, 1, 3, 40), player(131, 14, 1, 3, 9), player(132, 15, 3, 1, 4),
  ];
  const match = { match_id: 1, duration: 2000, players };
  const result = gameWards(match, 5);
  assert.equal(result.position, 5);
  assert.equal(result.opponent, 13); // the off laner, not their support
  assert.deepEqual(result.wards.map((w) => w.placedAt), [-5, 1700]);
  assert.equal(gameWards(match, 2).opponent, 12);
  assert.equal(gameWards(match, 99), null);
});

test('finds who placed the first mid observer', () => {
  const at = (time) => ({ obs_log: [{ time, ehandle: 1, x: 125, y: 130 }] });
  const players = [
    player(1, 1, 1, 1, 60), player(2, 2, 2, 2, 50, at(10)), player(3, 3, 3, 3, 40), player(4, 4, 3, 3, 9, at(-50)),
    player(5, 5, 1, 1, 4), player(128, 6, 2, 2, 50, at(-60)),
  ];
  assert.equal(gameWards({ match_id: 1, players }, 4).openedMid, true);
  assert.equal(gameWards({ match_id: 1, players }, 2).openedMid, false);
});

test('picks games of the side and position, same enemy hero first', () => {
  const entry = (match_id, slot, enemy, extra) => ({
    match_id, player_slot: slot, version: 22, lane_role: 2, last_hits: 280, duration: 2400, start_time: 1000,
    heroes: { 0: { hero_id: 50 }, 128: { hero_id: enemy } }, ...extra,
  });
  const list = [entry(1, 0, 8), entry(2, 0, 9), entry(3, 128, 9), entry(4, 0, 9, { lane_role: 1 }), entry(5, 0, 9, { version: null })];
  assert.deepEqual(pickGames(list, { side: 'radiant', position: 2, opponent: 9 }, 2000), [2, 1]);
});
