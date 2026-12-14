import assert from 'node:assert/strict';
import { test } from 'node:test';
import { analyse, isPos4, registerHeroes, type Match, type Player } from '../src/lib/pos4.ts';

registerHeroes([1, 2, 3, 4, 5, 6].map((id) => ({ id, name: `npc_dota_hero_${id}` })));

function player(slot: number, hero: number, laneRole: number, lastHits: number, extra: Partial<Player> = {}): Player {
  return {
    player_slot: slot, hero_id: hero, lane_role: laneRole, lh_t: Array(11).fill(lastHits),
    runes_log: [], kills_log: [], assists_log: [], deaths_log: [], ...extra,
  };
}

function setup(four: Partial<Player>, ownMid: Partial<Player> = {}) {
  const me = player(3, 4, 3, 20, four);
  const match: Match = {
    match_id: 1,
    duration: 2000,
    players: [
      player(0, 1, 1, 60), player(1, 2, 2, 55, ownMid), player(2, 3, 3, 45), me, player(4, 5, 1, 8),
      player(128, 6, 2, 50),
    ],
  };
  return { match, me };
}
const run = (s: ReturnType<typeof setup>) => analyse(s.match, s.me, (id) => `Hero${id}`);

test('picks the support outside the safe lane as the 4', () => {
  const { match, me } = setup({});
  assert.equal(isPos4(match, me), true);
  assert.equal(isPos4(match, match.players[4]), false);
  assert.equal(isPos4(match, match.players[0]), false);
});

test('a water rune counts, a bounty rune does not', () => {
  const [four, six] = run(setup({ runes_log: [{ time: 240, key: '7' }, { time: 360, key: '5' }] }));
  assert.equal(four.helped, true);
  assert.equal(six.helped, false);
  assert.deepEqual(six.events, ['took bounty rune']);
});

/** A team fight from 360 to 400 where the player at `index` died at x,y. */
function withFight(s: ReturnType<typeof setup>, index: number, x: number, y: number) {
  const players = s.match.players.map(() => ({}));
  players[index] = { deaths_pos: { [x]: { [y]: 1 } } };
  s.match.teamfights = [{ start: 360, end: 400, players }];
  return s;
}

test('a kill on the enemy mid counts only inside the window', () => {
  const [four, six] = run(setup({ kills_log: [{ time: 365, key: 'npc_dota_hero_6' }] }));
  assert.equal(four.helped, false);
  assert.deepEqual(six, { minute: 6, helped: true, events: ['killed Hero6 (spot unknown)'] });
});

test('a top lane kill does not count, even with the own mid there', () => {
  const kill = { time: 384, key: 'npc_dota_hero_6' };
  const six = run(withFight(setup({ kills_log: [kill] }, { assists_log: [kill] }), 5, 84, 151))[1];
  assert.deepEqual(six, { minute: 6, helped: false, events: ['killed Hero6 (away from mid)'] });
});

test('a kill in mid counts whoever the victim is', () => {
  const s = setup({ assists_log: [{ time: 384, key: 'npc_dota_hero_6' }] });
  s.match.players[5].lane_role = 1;
  assert.deepEqual(run(withFight(s, 5, 125, 131))[1], { minute: 6, helped: true, events: ['assisted on Hero6'] });
});

test('a side lane kill with no known spot does not count', () => {
  const s = setup({ kills_log: [{ time: 250, key: 'npc_dota_hero_6' }] });
  s.match.players[5].lane_role = 1;
  assert.equal(run(s)[0].helped, false);
});

test('dying to the enemy mid counts', () => {
  const [four] = run(setup({ deaths_log: [{ time: 230, key: 'npc_dota_hero_6' }] }));
  assert.equal(four.helped, true);
});
