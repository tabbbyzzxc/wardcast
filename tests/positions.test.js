import assert from 'node:assert/strict';
import { test } from 'node:test';
import { guessPositions, listedPosition, matchPositions } from '../server/positions.js';

const inMatch = (slot, lane_role, hits) => ({ player_slot: slot, lane_role, lh_t: Array(11).fill(hits) });
const team = [inMatch(0, 2, 50), inMatch(1, 1, 5), inMatch(2, 3, 40), inMatch(3, 3, 9), inMatch(4, 1, 60)];

test('reads all five positions from a match', () => {
  assert.deepEqual(Object.fromEntries(matchPositions({ players: team })), { 0: 2, 1: 5, 2: 3, 3: 4, 4: 1 });
});

test('a support roaming in mid does not become the mid', () => {
  const players = team.with(3, inMatch(3, 2, 9));
  assert.equal(matchPositions({ players }).get(0), 2);
  assert.equal(matchPositions({ players }).get(3), 4);
});

// last hits over a 40 minute game
const listed = { 1: [1, 300], 2: [2, 280], 3: [3, 220], 4: [3, 60], 5: [1, 40] };
const entry = (position) => ({ version: 22, lane_role: listed[position][0], last_hits: listed[position][1], duration: 2400 });
const played = (counts) => Object.entries(counts).flatMap(([p, n]) => Array(n).fill(entry(p)));

test('reads the position from a match list entry', () => {
  assert.deepEqual([1, 2, 3, 4, 5].map((p) => listedPosition(entry(p))), [1, 2, 3, 4, 5]);
  assert.equal(listedPosition({ ...entry(1), version: null }), null);
});

const laneRoles = {
  1: { 1: 90, 2: 5, 3: 5 }, 2: { 1: 5, 2: 90, 3: 5 }, 3: { 1: 5, 2: 5, 3: 90 },
  4: { 1: 40, 2: 5, 3: 55 }, 5: { 1: 60, 2: 5, 3: 35 },
};
const heroes = [
  { id: 1, roles: ['Carry'] }, { id: 2, roles: ['Nuker'] }, { id: 3, roles: ['Durable'] },
  { id: 4, roles: ['Support'] }, { id: 5, roles: ['Support'] },
];
const guess = (players) => guessPositions(players, { heroes, laneRoles });

test('a clear lineup', () => {
  const result = guess([4, 2, 5, 1, 3].map((p) => ({ heroId: p, matches: played({ [p]: 10 }) })));
  assert.deepEqual(result.map((r) => r.position), [4, 2, 5, 1, 3]);
  assert.ok(result.every((r) => r.confidence > 0.95));
});

test('two usual mids: the one on a mid hero gets mid, the other a free position', () => {
  const result = guess([
    { heroId: 3, matches: played({ 2: 10, 3: 2 }) },
    { heroId: 2, matches: played({ 2: 10 }) },
    { heroId: 1, matches: played({ 1: 10 }) },
    { heroId: 4, matches: played({ 4: 10 }) },
    { heroId: 5, matches: played({ 5: 10 }) },
  ]);
  assert.deepEqual(result.map((r) => r.position), [3, 2, 1, 4, 5]);
});

test('works from heroes alone', () => {
  const result = guess([1, 2, 3, 4, 5].map((heroId) => ({ heroId })));
  assert.deepEqual(result.slice(0, 3).map((r) => r.position), [1, 2, 3]);
});
