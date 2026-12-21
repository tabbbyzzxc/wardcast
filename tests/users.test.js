import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createGames } from '../server/games.js';
import { addUser, findUser, gsiConfig, LOCAL, readUsers, writeUsers } from '../server/users.js';

const gsi = (accountid, matchid, state) => ({
  player: { accountid: String(accountid) },
  map: { matchid, game_state: `DOTA_GAMERULES_STATE_${state}` },
});
const ann = { key: 'a', name: 'ann', accountId: 1 };
const bob = { key: 'b', name: 'bob', accountId: 2 };

test('two users have separate states', () => {
  const games = createGames();
  games.receive(ann, gsi(1, '100', 'HERO_SELECTION'));
  games.receive(bob, gsi(2, '200', 'GAME_IN_PROGRESS'));
  assert.equal(games.state(ann).matchId, '100');
  assert.equal(games.state(bob).matchId, '200');
  assert.equal(games.drafting(ann), true);
  assert.equal(games.drafting(bob), false);
  assert.equal(games.state({ ...ann, key: 'c' }), null);
});

test('knows whether a player is in a match, until their game goes quiet', () => {
  let now = 1000;
  const games = createGames(() => now);
  assert.equal(games.gameOf(1), null);
  for (const [state, playing] of [['HERO_SELECTION', false], ['PRE_GAME', true], ['GAME_IN_PROGRESS', true], ['POST_GAME', false]]) {
    games.receive(ann, gsi(1, '100', state));
    assert.deepEqual(games.gameOf(1), { playing, matchId: '100' }, state);
  }
  games.receive(ann, { player: { accountid: '1' } }); // in the menu
  assert.deepEqual(games.gameOf(1), { playing: false, matchId: null });
  now += 61_000;
  assert.equal(games.gameOf(1), null);
});

test('ignores a user who claims to be someone else', () => {
  const games = createGames();
  games.receive(bob, gsi(1, '100', 'GAME_IN_PROGRESS'));
  assert.equal(games.gameOf(1), null);
});

test('without a user list only the local key works, and with one it does not', () => {
  assert.equal(findUser(null, undefined), LOCAL);
  assert.equal(findUser(null, LOCAL.key), LOCAL);
  assert.equal(findUser(null, 'x'), null);
  assert.equal(findUser([ann, bob], 'b'), bob);
  for (const key of [undefined, '', LOCAL.key]) assert.equal(findUser([ann, bob], key), null);
  assert.equal(findUser([], undefined), null);
});

test('adding someone again replaces their key', () => {
  const first = addUser(null, 'ann', 1);
  const second = addUser([...first.users, bob], 'ann', 1);
  assert.deepEqual(second.users, [bob, second.user]);
  assert.notEqual(first.user.key, second.user.key);
});

test('a missing list is null, but a broken one is an error', () => {
  const dir = mkdtempSync(join(tmpdir(), 'wardtracker-test-'));
  try {
    const file = join(dir, 'users.json');
    assert.equal(readUsers(file), null);
    writeUsers([ann], file);
    assert.deepEqual(readUsers(file), [ann]);
    writeFileSync(file, '[{');
    assert.throws(() => readUsers(file));
  } finally {
    rmSync(dir, { recursive: true });
  }
});

test('writes the address and key into the GSI config', () => {
  const template = readFileSync(new URL('../gamestate_integration_wardtracker.cfg', import.meta.url), 'utf8');
  const config = gsiConfig(template, 'https://wards.example', 'secret');
  assert.match(config, /"uri"\s+"https:\/\/wards\.example\/gsi"/);
  assert.match(config, /"token" "secret"/);
  assert.ok(!config.includes(LOCAL.key));
});
