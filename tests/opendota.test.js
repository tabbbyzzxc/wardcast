import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createOpenDota } from '../server/opendota.js';

async function setup(t, answer, options = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'wardtracker-test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const calls = [];
  const fetch = async (url) => {
    calls.push(url.replace('https://api.opendota.com/api', ''));
    return answer(url, calls.length);
  };
  return { calls, create: () => createOpenDota({ dir, fetch, retryMs: 5, ...options }) };
}

test('a parsed match is fetched once, even after a restart', async (t) => {
  const { calls, create } = await setup(t, () => Response.json({ match_id: 5, version: 22 }));
  await create().match(5);
  assert.deepEqual(await create().match(5), { match_id: 5, version: 22 });
  assert.equal(calls.length, 1);
});

test('an unparsed match is not saved', async (t) => {
  const { calls, create } = await setup(t, () => Response.json({ match_id: 5, version: null }));
  await create().match(5);
  await create().match(5);
  assert.equal(calls.length, 2);
});

test('tries again after a 429', async (t) => {
  const { calls, create } = await setup(t, (url, n) => (n === 1 ? new Response('', { status: 429 }) : Response.json([])));
  assert.deepEqual(await create().playerMatches(1), []);
  assert.equal(calls.length, 2);
});

test('gives up at once when the daily limit is used', async (t) => {
  const { calls, create } = await setup(
    t,
    () => new Response('', { status: 429, headers: { 'X-Rate-Limit-Remaining-Day': '0' } }),
  );
  await assert.rejects(create().playerMatches(1), /today/);
  assert.equal(calls.length, 1);
});

test('holds calls over the limit for a minute, urgent ones first', async (t) => {
  const { calls, create } = await setup(t, () => Response.json([]), { perMinute: 1 });
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1_000_000 });
  const settle = async () => {
    for (let i = 0; i < 5; i++) await new Promise(setImmediate);
  };
  const players = () => calls.map((path) => path.match(/players\/(\d+)/)[1]);
  const api = create();
  api.playerMatches(1);
  api.playerMatches(2);
  api.playerMatches(3, { urgent: true });
  await settle();
  assert.deepEqual(players(), ['1']);
  t.mock.timers.tick(60_000);
  await settle();
  assert.deepEqual(players(), ['1', '3']);
  t.mock.timers.tick(60_000);
  await settle();
  assert.deepEqual(players(), ['1', '3', '2']);
});
