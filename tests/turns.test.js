import assert from 'node:assert/strict';
import { test } from 'node:test';
import { matchIdOf } from '../server/lineup.js';
import { isCurrent, nextToAsk } from '../server/turns.js';

const MINUTE = 60_000;
const NOW = 100 * MINUTE;
const friend = (id, part) => ({ id, game: null, inDota: false, lineup: null, askedAt: 0, ...part });
const playing = (matchId) => ({ playing: true, matchId });
const idle = { playing: false, matchId: null };

test('skips friends whose game says they are not in a match', () => {
  assert.equal(nextToAsk([friend('a', { game: idle, inDota: true }), friend('b', { game: playing('1'), askedAt: NOW - 1 })], NOW), 'b');
  assert.equal(nextToAsk([friend('a', { game: idle, inDota: true })], NOW), null);
});

test('takes turns between friends in a match', () => {
  const [a, b] = [friend('a', { game: playing('1') }), friend('b', { inDota: true })];
  const asked = [];
  for (let i = 1; i <= 4; i++) {
    const id = nextToAsk([a, b], NOW + i);
    asked.push(id);
    (id === 'a' ? a : b).askedAt = NOW + i;
  }
  assert.deepEqual(asked, ['a', 'b', 'a', 'b']);
});

test('stops once the lineup is known, and asks again for a new match', () => {
  const lineup = { matchId: '1' };
  assert.equal(nextToAsk([friend('a', { game: playing('1'), lineup })], NOW), null);
  assert.equal(nextToAsk([friend('a', { game: playing('2'), lineup, askedAt: NOW - 1 })], NOW), 'a');
});

test('checks for a new match now and then when the match ID is not known', () => {
  for (const part of [{ inDota: true, lineup: { matchId: '1' } }, { game: playing('1'), lineup: { matchId: null } }]) {
    assert.equal(nextToAsk([friend('a', { ...part, askedAt: NOW - MINUTE })], NOW), null);
    assert.equal(nextToAsk([friend('a', { ...part, askedAt: NOW - 2 * MINUTE })], NOW), 'a');
  }
});

test('rarely asks about friends not seen in Dota, and only after everyone else', () => {
  const hidden = friend('a', { askedAt: NOW - 6 * MINUTE });
  assert.equal(nextToAsk([hidden], NOW), 'a');
  assert.equal(nextToAsk([hidden, friend('b', { inDota: true, askedAt: NOW - 1 })], NOW), 'b');
  assert.equal(nextToAsk([{ ...hidden, askedAt: NOW - MINUTE }], NOW), null);
});

test('hides a lineup when the match is over or another one started', () => {
  assert.equal(isCurrent({ matchId: '1' }, null), true);
  assert.equal(isCurrent({ matchId: '1' }, playing('1')), true);
  assert.equal(isCurrent({ matchId: null }, playing('1')), true);
  assert.equal(isCurrent({ matchId: '1' }, playing('2')), false);
  assert.equal(isCurrent({ matchId: '1' }, idle), false);
});

test('reads the match ID as text', () => {
  assert.equal(matchIdOf({ match: { matchid: 123 } }), '123');
  assert.equal(matchIdOf({ teams: [] }), null);
});
