import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gameWards } from '../server/gameWards.js';
import { laneMatch } from '../server/laneMatch.js';
import { createPlayerWards, pickReplays } from '../server/playerWards.js';

const [SAFE, MID, OFF] = [[170, 80], [128, 128], [80, 170]]; // for Radiant
const places = [SAFE, MID, OFF, OFF, SAFE, OFF, MID, SAFE, SAFE, OFF];
const hits = [60, 50, 40, 9, 4, 61, 51, 41, 8, 3];
const slotOf = (i) => (i < 5 ? i : i + 123);
const unparsed = { match_id: 7, version: null, players: hits.map((_, i) => ({ account_id: i + 1, player_slot: slotOf(i), hero_id: i + 10 })) };
const csv = [
  'ward,observer,4,125.0,130.0,129.0,-30',
  'ward,sentry,4,170.5,80.0,129.0,200',
  ...places.flatMap(([x, y], i) => [`position,1,${i},70.0,70.0`, `position,2,${i},70.0,70.0`, `position,3,${i},${x},${y}`]),
  ...hits.map((n, i) => `hits,${i},${n}`),
].join('\r\n');

test('a replay gives the same facts as a parsed match', () => {
  const match = laneMatch(unparsed, csv);
  const games = unparsed.players.map((p) => gameWards(match, p.account_id));
  assert.deepEqual(games.map((g) => g.position), [1, 2, 3, 4, 5, 1, 2, 3, 4, 5]);
  assert.equal(games[1].opponent, 16);
  assert.equal(games[4].opponent, 17); // the Dire off laner, in the same lane
  assert.equal(games[4].openedMid, true);
  assert.equal(games[4].laneOnly, true);
  assert.deepEqual(games[4].wards, [
    { kind: 'observer', x: 125, y: 130, placedAt: -30 },
    { kind: 'sentry', x: 170.5, y: 80, placedAt: 200 },
  ]);
});

test('refuses a replay that stopped early', () => {
  assert.equal(laneMatch(unparsed, csv.split('\r\n').slice(0, -1).join('\n')), null);
});

const DAY = 86400;
const entry = (match_id, extra) => ({
  match_id, player_slot: 0, version: null, hero_id: 1, last_hits: 40, duration: 2400, start_time: 100 * DAY,
  heroes: { 0: { hero_id: 1 }, 128: { hero_id: 8 } }, ...extra,
});
const laneRoles = { 1: { 1: 10, 2: 0, 3: 10 }, 2: { 1: 1, 2: 9, 3: 0 } };

test('picks recent unparsed matches that fit, same enemy hero first', () => {
  const list = [
    entry(1), entry(2, { heroes: { 128: { hero_id: 9 } } }), entry(3, { version: 22 }), entry(4, { player_slot: 128 }),
    entry(5, { start_time: 80 * DAY }), entry(6, { last_hits: 300 }), entry(7, { last_hits: 300, hero_id: 2 }), entry(8, { duration: 500 }),
  ];
  const now = 101 * DAY;
  assert.deepEqual(pickReplays(list, { side: 'radiant', position: 5, opponent: 9 }, laneRoles, now), [2, 1]);
  assert.deepEqual(pickReplays(list, { side: 'radiant', position: 2, opponent: null }, laneRoles, now), [7]);
  assert.deepEqual(pickReplays(list, { side: 'radiant', position: 1, opponent: null }, laneRoles, now), []);
});

test('adds replays when parsed games are few, and one bad replay does not stop it', async () => {
  const today = Date.now() / 1000;
  const openDota = { playerMatches: async () => [1, 2, 3].map((id) => entry(id, { start_time: today - DAY })), laneRoles: async () => ({}) };
  const wards = createPlayerWards(openDota, async (id) => {
    if (id === 1) throw new Error('expired');
    return { ...laneMatch(unparsed, csv), match_id: id };
  });
  const ask = () => wards(5, { side: 'radiant', position: 5, opponent: null });
  assert.equal(ask().loading, true);
  await new Promise((resolve) => setTimeout(resolve, 20));
  const result = ask();
  assert.deepEqual(result.games.map((g) => g.matchId), [2, 3]);
  assert.deepEqual([result.loading, result.replays, result.failed], [false, null, 0]);
});

test('gives up when the first replays are all another position', async () => {
  const today = Date.now() / 1000;
  const list = [1, 2, 3, 4, 5, 6].map((id) => entry(id, { start_time: today - DAY }));
  const read = [];
  const wards = createPlayerWards({ playerMatches: async () => list, laneRoles: async () => ({}) }, async (id) => {
    read.push(id);
    return { ...laneMatch(unparsed, csv), match_id: id };
  });
  wards(5, { side: 'radiant', position: 4, opponent: null }); // always a 5 in these matches
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.deepEqual(read, [1, 2, 3, 4]);
});

test('gives a support the games in both support positions, own position first', async () => {
  const today = Date.now() / 1000;
  const parsed = (id, lane_role) => entry(id, { version: 22, lane_role, start_time: today - DAY });
  const list = [parsed(1, 3), parsed(2, 1), parsed(3, 2)]; // 4, 5, and a mid support that counts as a 4
  const openDota = {
    playerMatches: async () => list,
    laneRoles: async () => ({}),
    match: async (id) => ({ ...laneMatch(unparsed, csv), match_id: id }), // account 4 is a 4, account 5 a 5
  };
  const wards = createPlayerWards(openDota);
  for (const [account, position] of [[5, 5], [5, 4]]) {
    wards(account, { side: 'radiant', position, opponent: null });
    await new Promise((resolve) => setTimeout(resolve, 20));
    const { games, total } = wards(account, { side: 'radiant', position, opponent: null });
    assert.equal(total, 3);
    assert.deepEqual(games.map((g) => g.position), [5, 5, 5]);
  }
});
