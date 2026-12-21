import assert from 'node:assert/strict';
import { test } from 'node:test';
import { nowPeriod, toMinutes, toPeriod } from '../src/lib/period.ts';
import { findPlaces, listedSpots, matchupGames, phaseGames, spotsIn, wardState, type GameWards, type Ward } from '../src/lib/wardHabits.ts';
import { formatTimes, likelyOpponent, swapPosition, type Spot } from '../src/lib/wards.ts';

const ward = (x: number, placedAt: number, kind: Ward['kind'] = 'observer'): Ward => ({ x, y: 100, placedAt, kind });
const game = (matchId: number, wards: Ward[] = [], extra: Partial<GameWards> = {}): GameWards => ({
  matchId, wards, duration: 2400, position: 5, opponent: null, openedMid: false, ...extra,
});
const spots = (games: GameWards[], from = -Infinity, to = Infinity) => spotsIn(findPlaces(games), games, { from, to });
const short = (list: Spot[]) => list.map((s) => [s.kind, s.x, s.games, s.of, s.usualTime]);

test('two nearby wards are one spot, a far one and another kind are not', () => {
  const games = [game(1, [ward(100, 0), ward(150, 60)]), game(2, [ward(102, 30), ward(101, 90, 'sentry')])];
  assert.deepEqual(short(spots(games)), [
    ['observer', 101, 2, 2, 15],
    ['observer', 150, 1, 2, 60],
    ['sentry', 101, 1, 2, 90],
  ]);
});

test('the same spot twice in one game counts once', () => {
  assert.equal(spots([game(1, [ward(100, 0), ward(100, 100)])])[0].games, 1);
});

test('one place before the horn and at 7:00 is two habits', () => {
  assert.deepEqual(spots([game(1, [ward(100, -40)]), game(2, [ward(100, 420)])]).map((s) => s.usualTime), [-40, 420]);
});

test('only the chosen period counts, with the start but not the end', () => {
  const games = [game(1, [ward(100, 599), ward(120, 600), ward(140, 1499), ward(160, 1500)])];
  assert.deepEqual(spots(games, 600, 1500).map((s) => s.x), [120, 140]);
});

test('games that ended earlier are left out of the count', () => {
  const games = [game(1, [ward(100, 2000)]), game(2, [], { duration: 1500 }), game(3)];
  assert.deepEqual(short(spots(games)), [['observer', 100, 1, 2, 2000]]);
});

test('falls back from hero to attack type to all games', () => {
  const attackOf = (id: number) => (id < 10 ? 'Melee' : 'Ranged');
  const games = [1, 1, 2, 20].map((opponent, i) => game(i, [], { opponent }));
  const used = (list: GameWards[], opponent: number | null) => {
    const { filter, games: found } = matchupGames(list, opponent, attackOf);
    return [filter, found.length];
  };
  assert.deepEqual(used([...games, game(9, [], { opponent: 1 })], 1), ['hero', 3]);
  assert.deepEqual(used(games, 1), ['attack', 3]);
  assert.deepEqual(used(games, 20), ['position', 4]);
  assert.deepEqual(used(games, null), ['position', 4]);
});

const spot = (x: number, usualTime: number, games: number, extra: Partial<Spot> = {}): Spot => ({
  x, y: 0, kind: 'observer', mid: false, games, of: 9, times: [usualTime], usualTime, ...extra,
});

test('lists early observers next to late ones, and every lane mid observer of a support', () => {
  const list = [
    spot(1, 310, 5), spot(2, 320, 4), spot(3, 330, 3), spot(4, 340, 2),
    spot(5, 10, 1), spot(6, 590, 1, { mid: true }), spot(7, 20, 2, { kind: 'sentry' }), spot(8, 30, 1, { kind: 'sentry' }),
  ];
  const { observers, sentries } = listedSpots(list, 5);
  assert.deepEqual(observers.map((s) => s.x), [5, 1, 2, 3, 6]);
  assert.deepEqual(sentries.map((s) => s.x), [7]);
  assert.deepEqual(listedSpots(list, 2).observers.map((s) => s.x), [5, 1, 2, 3]); // not for the mid
});

test('after the lane, lists only spots used at least twice, except for the carry', () => {
  const list = [spot(1, 900, 2), spot(2, 800, 1)];
  assert.deepEqual(listedSpots(list, 5).observers.map((s) => s.x), [1]);
  assert.deepEqual(listedSpots(list, 1).observers.map((s) => s.x), [2, 1]);
});

test('a ward is up from its usual time until it runs out', () => {
  const at = (clock: number, kind: Ward['kind'] = 'observer') => wardState({ kind, times: [100] }, clock);
  assert.deepEqual([at(99), at(100), at(460), at(461), at(461, 'sentry')], ['later', 'up', 'up', 'gone', 'up']);
});

test('shows a range when the times vary a lot', () => {
  assert.equal(formatTimes({ times: [60, 90, 120], usualTime: 90 }), '1:30');
  assert.equal(formatTimes({ times: [600, 750, 900], usualTime: 750 }), '10:00–15:00');
});

test('turns slider minutes into a period and back', () => {
  assert.deepEqual(toPeriod([5, 10]), { from: 300, to: 600 });
  assert.deepEqual(toPeriod([0, 50]), { from: -Infinity, to: Infinity });
  assert.deepEqual(toMinutes(nowPeriod(1200)), [13, 22]);
  assert.deepEqual(toMinutes(nowPeriod(-30)), [0, 2]);
  assert.deepEqual(toMinutes(nowPeriod(4000)), [50, 50]);
});

test('correcting a position swaps two players', () => {
  assert.deepEqual(swapPosition([1, 2, 3, 4, 5], 4, 4), [1, 2, 3, 5, 4]);
  assert.deepEqual(swapPosition([1, 2, 3, 4, 5], 0, 1), [1, 2, 3, 4, 5]);
});

test('a pos 5 lanes against the off laner, a pos 4 against the carry', () => {
  const team = ([1, 2, 3, 4, 5] as const).map((position) => ({ heroId: position * 10, position }));
  assert.deepEqual([likelyOpponent(5, team), likelyOpponent(4, team), likelyOpponent(2, team)], [30, 10, 20]);
  assert.equal(likelyOpponent(2, []), null);
});

test('a support keeps only their own position in the lane, and all support games later', () => {
  const wards = [ward(100, 599), ward(120, 600)];
  const games = [game(1, wards), game(2, wards, { position: 4 }), game(3, [ward(100, 50)], { laneOnly: true })];
  const seen = (phase: 'lane' | 'later') => phaseGames(games, phase, 5).map((g) => [g.matchId, g.wards.map((w) => w.placedAt)]);
  assert.deepEqual(seen('lane'), [[1, [599]], [3, [50]]]);
  assert.deepEqual(seen('later'), [[1, [600]], [2, [600]]]);
});
