// Draws the minimap background from saved replay positions: where heroes walk is bright, trees and cliffs are dark.
// Run again after a map change, once new replays are parsed: node scripts/make-map.mjs
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { crc32, deflateSync, gunzipSync } from 'node:zlib';

const positions = fileURLToPath(new URL('../data/positions/', import.meta.url));
const output = fileURLToPath(new URL('../src/assets/map.png', import.meta.url));
const SCALE = 4; // pixels per map unit
const SIZE = 128 * SCALE; // the map runs from 64 to 192
const CAP = 5; // visits that count per pixel, so that lanes do not outshine everything

const visits = new Uint32Array(SIZE * SIZE);
for (const file of readdirSync(positions).filter((name) => name.endsWith('.csv.gz'))) {
  for (const line of gunzipSync(readFileSync(positions + file)).toString().split('\n')) {
    const [, , , , x, y] = line.trim().split(',');
    const column = Math.floor((x - 64) * SCALE);
    const row = Math.floor((192 - y) * SCALE);
    if (column >= 0 && column < SIZE && row >= 0 && row < SIZE) visits[row * SIZE + column]++;
  }
}

const pixels = Buffer.alloc((SIZE + 1) * SIZE); // each row starts with a filter byte
for (let row = 0; row < SIZE; row++) {
  for (let column = 0; column < SIZE; column++) {
    let sum = 0;
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const r = row + dy;
        const c = column + dx;
        if (r < 0 || c < 0 || r >= SIZE || c >= SIZE) continue;
        sum += Math.min(visits[r * SIZE + c], CAP) * Math.exp(-(dx * dx + dy * dy) / 6);
      }
    }
    pixels[row * (SIZE + 1) + 1 + column] = Math.round(255 * (1 - Math.exp(-sum / 9)));
  }
}

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type), data]);
  const length = Buffer.alloc(4);
  const checksum = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  checksum.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, checksum]);
}

const header = Buffer.alloc(13); // 8-bit greyscale
header.writeUInt32BE(SIZE, 0);
header.writeUInt32BE(SIZE, 4);
header[8] = 8;
const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
writeFileSync(
  output,
  Buffer.concat([signature, chunk('IHDR', header), chunk('IDAT', deflateSync(pixels, { level: 9 })), chunk('IEND', Buffer.alloc(0))]),
);
