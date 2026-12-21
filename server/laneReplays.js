// Reads the lane phase of a match that OpenDota did not parse. The replay goes straight from the download into
// the parser, which stops at 10:00, so only about a quarter of it is downloaded and nothing is saved but wards.
import { spawn } from 'node:child_process';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { constants, setPriority } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { createZstdDecompress, gunzipSync, gzipSync } from 'node:zlib';
import { laneMatch } from './laneMatch.js';
import { openDota } from './opendota.js';
import { classpath, java, REPLAY_URL } from './replays.js';

const cacheDir = fileURLToPath(new URL('../data/lane-wards', import.meta.url));
const TIMEOUT = 60_000;
const RETRY_MS = 10 * 60_000;
const failed = new Map(); // matchId -> when, so that an expired replay is not asked for again and again
const running = new Map(); // matchId -> promise, for two players in the same match
let queue = Promise.resolve();

export function available() {
  try {
    return Boolean(classpath('LaneWards'));
  } catch {
    return false; // the parser is not set up
  }
}

const cacheFile = (matchId) => join(cacheDir, `${matchId}.json.gz`);

async function saved(matchId) {
  try {
    return JSON.parse(gunzipSync(await readFile(cacheFile(matchId))).toString());
  } catch {
    return null; // missing or damaged: read the replay again
  }
}

/**
 * Runs one replay at a time, so that the match being played keeps its connection and processor.
 * Gives null if nobody `wanted` it any more when its turn came.
 */
export async function laneReplay(matchId, { wanted = () => true } = {}) {
  const hit = await saved(matchId);
  if (hit) return hit;
  if (!running.has(matchId)) {
    const job = queue.then(() => (wanted() ? load(matchId) : null)).finally(() => running.delete(matchId));
    queue = job.catch(() => {});
    running.set(matchId, job);
  }
  return running.get(matchId);
}

async function load(matchId) {
  if (Date.now() - (failed.get(matchId) ?? 0) < RETRY_MS) throw new Error('This replay could not be read a moment ago.');

  const match = await openDota.match(matchId, { urgent: true });
  if (match.version != null) return match; // parsed in the meantime, and complete
  try {
    if (!REPLAY_URL.test(match.replay_url ?? '')) throw new Error('No replay link.');
    const result = laneMatch(match, await stream(match.replay_url));
    if (!result) throw new Error('The replay does not fit the match.');
    const file = cacheFile(matchId);
    await mkdir(cacheDir, { recursive: true });
    await writeFile(`${file}.tmp`, gzipSync(JSON.stringify(result)));
    await rename(`${file}.tmp`, file);
    return result;
  } catch (error) {
    failed.set(matchId, Date.now());
    console.error(`lane replay ${matchId}: ${error.message}`);
    throw error;
  }
}

async function stream(url) {
  const cp = classpath('LaneWards');
  const stop = new AbortController();
  const signal = AbortSignal.any([stop.signal, AbortSignal.timeout(TIMEOUT)]);
  try {
    const res = await fetch(url, { signal });
    if (!res.ok) throw new Error(`Valve answered ${res.status}.`);

    const child = spawn(java(), ['-cp', cp, 'LaneWards'], { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true, signal });
    const exit = new Promise((resolve, reject) => child.on('error', reject).on('close', resolve));
    exit.catch(() => {});
    try {
      setPriority(child.pid, constants.priority.PRIORITY_BELOW_NORMAL);
    } catch {
      // it already ended, or never started
    }
    // The parser closes its input at 10:00, which ends the pipeline early. Its exit code tells whether that was right.
    const input = pipeline(Readable.fromWeb(res.body), createZstdDecompress(), child.stdin).catch((error) => error);
    let csv = '';
    for await (const part of child.stdout.setEncoding('utf8')) csv += part;
    const code = await exit;
    if (code !== 0) {
      stop.abort();
      throw new Error(`The parser stopped (${code}): ${(await input)?.message ?? 'no more data'}.`);
    }
    return csv;
  } finally {
    stop.abort(); // drops the rest of the download
  }
}
