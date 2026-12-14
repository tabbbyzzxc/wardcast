import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lineupOf, parseWhitelist } from '../server/lineup.js';

const player = (i, heroid = i + 1) => ({ accountid: i + 1, heroid, team: i < 5 ? 2 : 3, name: `p${i}` });
const stats = (players) => ({ teams: [{ players: players.slice(0, 5) }, { players: players.slice(5) }] });
const ten = [...Array(10).keys()].map((i) => player(i));

test('gives the other team and its side, and only heroes for the own team', () => {
  const { side, enemies, allies } = lineupOf(stats(ten), 7);
  assert.equal(side, 'radiant');
  assert.deepEqual(enemies.map((p) => p.accountId), [1, 2, 3, 4, 5]);
  assert.deepEqual(allies, [6, 7, 8, 9, 10].map((heroId) => ({ heroId })));
});

test('shows nothing until all ten heroes are picked', () => {
  assert.equal(lineupOf(stats([...ten.slice(0, 9), player(9, 0)]), 1), null);
});

test('shows nothing to someone who is not in the match', () => {
  assert.equal(lineupOf(stats(ten), 999), null);
});

test('accepts Friend IDs and Steam IDs in the whitelist, and skips junk', () => {
  assert.deepEqual([...parseWhitelist('7, 76561197960265736,abc,')], ['76561197960265735', '76561197960265736']);
});
