// Downloads a match replay, keeps only hero positions, and deletes the replay. One match at a time.
import { execFile } from 'node:child_process';
import { createWriteStream, existsSync, readdirSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { createZstdDecompress, gunzipSync, gzipSync } from 'node:zlib';
import { openDota } from './opendota.js';

const run = promisify(execFile);
const parserDir = fileURLToPath(new URL('../parser', import.meta.url));
const cacheDir = fileURLToPath(new URL('../data/positions', import.meta.url));
export const REPLAY_URL = /^http:\/\/replay\d+\.valve\.net\/570\/[\w.]+$/;
const MAX_WAITING = 20;

const jobs = new Map(); // matchId -> { status, error? } for matches not yet in the cache
let queue = Promise.resolve();

const cacheFile = (matchId) => join(cacheDir, `${matchId}.csv.gz`);

export async function positions(matchId) {
  return gunzipSync(await readFile(cacheFile(matchId))).toString();
}

export function status(matchId) {
  if (existsSync(cacheFile(matchId))) return { status: 'ready' };
  return jobs.get(matchId) ?? { status: 'none' };
}

export function request(matchId) {
  const current = status(matchId);
  if (current.status !== 'none' && current.status !== 'failed') return current;
  const waiting = [...jobs.values()].filter((j) => j.status !== 'failed').length;
  if (waiting >= MAX_WAITING) return { status: 'failed', error: 'The parse queue is full. Try again later.' };

  jobs.set(matchId, { status: 'queued' });
  queue = queue.then(() =>
    parse(matchId).then(
      () => jobs.delete(matchId),
      (error) => {
        console.error(`replay ${matchId}:`, error.message);
        jobs.set(matchId, { status: 'failed', error: error.userMessage ?? 'Could not parse this replay.' });
      },
    ),
  );
  return jobs.get(matchId);
}

function fail(userMessage) {
  return Object.assign(new Error(userMessage), { userMessage });
}

export const java = () => (process.env.JAVA_HOME ? join(process.env.JAVA_HOME, 'bin', 'java') : 'java');

/** Throws if the parser is not set up, or was set up before `program` existed. */
export function classpath(program) {
  const lib = join(parserDir, 'lib');
  if (!existsSync(join(parserDir, 'out', `${program}.class`))) throw fail('Run "npm run setup:parser" first.');
  return [join(parserDir, 'out'), ...readdirSync(lib).map((jar) => join(lib, jar))].join(delimiter);
}

async function parse(matchId) {
  const cp = classpath('Positions');
  jobs.set(matchId, { status: 'downloading' });

  const { replay_url: url } = await openDota.match(matchId);
  if (!url || !REPLAY_URL.test(url)) throw fail('No replay link for this match.');

  const dir = await mkdtemp(join(tmpdir(), 'wardtracker-'));
  try {
    const replay = await fetch(url, { signal: AbortSignal.timeout(10 * 60_000) });
    if (!replay.ok) throw fail('Valve no longer has this replay.');
    const dem = join(dir, `${matchId}.dem`);
    await pipeline(Readable.fromWeb(replay.body), createZstdDecompress(), createWriteStream(dem));

    jobs.set(matchId, { status: 'parsing' });
    const { stdout } = await run(java(), ['-cp', cp, 'Positions', dem], { maxBuffer: 64 * 1024 * 1024, timeout: 120_000 });
    if (!stdout) throw fail('The replay had no positions.');

    await mkdir(cacheDir, { recursive: true });
    await writeFile(`${cacheFile(matchId)}.tmp`, gzipSync(stdout));
    await rename(`${cacheFile(matchId)}.tmp`, cacheFile(matchId));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
