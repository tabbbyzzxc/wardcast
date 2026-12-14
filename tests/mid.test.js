import assert from 'node:assert/strict';
import { test } from 'node:test';
import { midTime } from '../server/mid.js';

const me = String(76561197960265728n + 7n);
const line = (second, x, y, id = me) => `${second},4,${id},Lion,${x},${y}`;

test('counts only my seconds in mid inside each window', () => {
  const csv = [
    line(209, 128, 128), // before the window
    line(240, 128, 128),
    line(241, 110, 145),
    line(242, 80, 160), // top lane
    line(360, 128, 128, 'someone-else'),
    line(361, 130, 126),
  ].join('\n');
  assert.deepEqual(midTime(csv, 7), [{ minute: 4, seconds: 2 }, { minute: 6, seconds: 1 }]);
});

test('returns null for a player who is not in the replay', () => {
  assert.equal(midTime(line(240, 128, 128), 8), null);
});
