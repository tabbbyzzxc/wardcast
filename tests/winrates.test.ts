import assert from 'node:assert/strict';
import { test } from 'node:test';
import { recentGames, winrates } from '../server/winrates.js';
import { formatRecord } from '../src/lib/winrates.ts';

const game = (player_slot: number, radiant_win: boolean | null) => ({ player_slot, radiant_win });
const api = (list: unknown[], heroResults: () => Promise<unknown>) => ({ playerMatches: async () => list, heroResults });

test('counts wins on both sides in the ten newest games with a result', () => {
  const list = [game(0, true), game(0, false), game(128, false), game(130, true), game(1, null), ...Array(10).fill(game(0, true))];
  assert.deepEqual(recentGames(list), { won: 8, played: 10 });
  assert.deepEqual(recentGames([game(128, false)]), { won: 1, played: 1 });
});

test('a hidden profile is not a 0% winrate', async () => {
  const none = { hidden: true, recent: null, hero: null, heroRecent: null };
  assert.deepEqual(await winrates(api([], async () => ({ win: 0, lose: 0 })), 1, 2), none);
});

test('keeps the last games when the hero record fails', async () => {
  const list = [{ ...game(0, true), hero_id: 2 }, { ...game(0, false), hero_id: 3 }];
  const failed = await winrates(api(list, async () => { throw new Error('limit'); }), 1, 2);
  assert.deepEqual(failed, { hidden: false, recent: { won: 1, played: 2 }, hero: null, heroRecent: { won: 1, played: 1 } });
  assert.deepEqual((await winrates(api(list, async () => ({ win: 3, lose: 1 })), 1, 2)).hero, { won: 3, played: 4 });
});

test('asks for older hero games only when the match list has too few', async () => {
  let asked = 0;
  const run = (onHero: number) => {
    const list = Array.from({ length: 200 }, (_, i) => ({ ...game(0, true), hero_id: i < onHero ? 2 : 3 }));
    const heroMatches = async () => (asked++, Array(10).fill(game(0, false)));
    return winrates({ ...api(list, async () => ({ win: 1, lose: 1 })), heroMatches }, 1, 2);
  };
  assert.deepEqual((await run(12)).heroRecent, { won: 10, played: 10 });
  assert.equal(asked, 0);
  assert.deepEqual((await run(9)).heroRecent, { won: 0, played: 10 });
  assert.equal(asked, 1);
});

test('shows a percentage only with enough games', () => {
  assert.equal(formatRecord({ won: 2, played: 3 }), 'won 2 of 3');
  assert.equal(formatRecord({ won: 7, played: 12 }), 'won 7 of 12 (58%)');
  assert.equal(formatRecord({ won: 0, played: 0 }), 'no games');
});
