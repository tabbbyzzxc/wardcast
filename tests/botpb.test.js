import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decode, fixed64Field, uintField } from '../bot/protobuf.js';

test('encodes the spectate request the way protobuf does', () => {
  const request = Buffer.concat([fixed64Field(1, '76561197960265735'), uintField(2, 0)]);
  assert.equal(request.toString('hex'), '0907000000010010011000');
});

test('reads back a spectate response, including multi-byte numbers', () => {
  const response = Buffer.concat([fixed64Field(4, 90000000000000001n), uintField(5, 300)]);
  assert.deepEqual(decode(response), { 4: 90000000000000001n, 5: 300n });
});
