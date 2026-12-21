// The only place that talks to OpenDota: one request queue, retries, and a disk cache of parsed matches.
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync, gzipSync } from 'node:zlib';

const API = 'https://api.opendota.com/api';
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const LIST_TTL = 2 * MINUTE;
const PARSE_COST = 10; // a parse request counts as 10 calls
const MAX_TRIES = 4;
export const LIST_LENGTH = 200;
const LIST_FIELDS = ['version', 'hero_id', 'lane_role', 'last_hits', 'duration', 'start_time', 'player_slot', 'heroes'];

const fail = (message, status = 502) => Object.assign(new Error(message), { status, userMessage: message });

/** The free limit is 60 calls a minute; a few are left for anything else on this connection. */
export function createOpenDota({
  dir = fileURLToPath(new URL('../data', import.meta.url)),
  fetch = globalThis.fetch,
  perMinute = 55,
  parallel = 8,
  retryMs = 10_000,
} = {}) {
  const waiting = [];
  let sent = []; // one timestamp per call in the last minute
  let active = 0;
  let pausedUntil = 0;
  let timer;

  function pump() {
    clearTimeout(timer);
    while (active < parallel && waiting.length > 0) {
      const now = Date.now();
      sent = sent.filter((at) => now - at < MINUTE);
      const over = sent.length + waiting[0].cost - perMinute;
      const readyAt = Math.max(pausedUntil, over > 0 ? sent[over - 1] + MINUTE : 0);
      if (readyAt > now) {
        timer = setTimeout(pump, readyAt - now);
        return;
      }
      const job = waiting.shift();
      for (let i = 0; i < job.cost; i++) sent.push(now);
      active++;
      send(job).finally(() => {
        active--;
        pump();
      });
    }
  }

  async function send(job) {
    try {
      const res = await fetch(API + job.path, { method: job.method, signal: AbortSignal.timeout(30_000) });
      if (res.status === 429) {
        if (res.headers.get('x-rate-limit-remaining-day') === '0') {
          throw fail('The OpenDota limit for today is used up.', 429);
        }
        if (++job.tries >= MAX_TRIES) throw fail('OpenDota rate limit reached. Try again in a minute.', 429);
        pausedUntil = Date.now() + retryMs;
        waiting.unshift(job);
        return;
      }
      if (!res.ok) throw fail(`OpenDota request failed (${res.status}).`, res.status === 404 ? 404 : 502);
      job.resolve(await res.json());
    } catch (error) {
      job.reject(error.userMessage ? error : fail('Could not reach OpenDota.'));
    }
  }

  /** Urgent calls (lane wards) go before the others. */
  function call(path, { urgent = false, cost = 1, method = 'GET' } = {}) {
    return new Promise((resolve, reject) => {
      const job = { path, method, cost, urgent, tries: 0, resolve, reject };
      const at = urgent ? waiting.findIndex((j) => !j.urgent) : -1;
      if (at === -1) waiting.push(job);
      else waiting.splice(at, 0, job);
      pump();
    });
  }

  // Shares one promise between callers for `ttl`. Failures are not kept.
  const memory = new Map();
  function remember(key, ttl, load) {
    const hit = memory.get(key);
    if (hit && Date.now() < hit.until) return hit.value;
    for (const [k, entry] of memory) if (Date.now() >= entry.until) memory.delete(k);
    const entry = { until: Date.now() + ttl, value: load() };
    memory.set(key, entry);
    entry.value.catch(() => memory.get(key) === entry && memory.delete(key));
    return entry.value;
  }

  async function readCache(file) {
    try {
      return JSON.parse(gunzipSync(await readFile(join(dir, file))).toString());
    } catch {
      return null; // missing or damaged: fetch it again
    }
  }

  async function writeCache(file, value) {
    const path = join(dir, file);
    try {
      await mkdir(dirname(path), { recursive: true });
      await writeFile(`${path}.tmp`, gzipSync(JSON.stringify(value)));
      await rename(`${path}.tmp`, path);
    } catch (error) {
      console.error(`cache ${file}:`, error.message); // the data is still good, it is just not saved
    }
  }

  /** Data that changes rarely, kept on disk for `days`. */
  async function constant(name, days, load) {
    return remember(name, DAY, async () => {
      const file = `constants/${name}.json.gz`;
      const saved = await readCache(file);
      if (saved && Date.now() - saved.at < days * DAY) return saved.value;
      try {
        const value = await load();
        await writeCache(file, { at: Date.now(), value });
        return value;
      } catch (error) {
        if (saved) return saved.value;
        throw error;
      }
    });
  }

  return {
    heroes: () => constant('heroes', 7, () => call('/heroes', { urgent: true })),

    /** How often each hero goes to the safe lane (1), mid (2) and off lane (3). */
    laneRoles: () =>
      constant('laneRoles', 7, async () => {
        const roles = [1, 2, 3];
        const rows = await Promise.all(roles.map((r) => call(`/scenarios/laneRoles?lane_role=${r}`, { urgent: true })));
        const heroes = {};
        for (const { hero_id, lane_role, games } of rows.flat()) {
          heroes[hero_id] ??= { 1: 0, 2: 0, 3: 0 };
          heroes[hero_id][lane_role] += Number(games);
        }
        return heroes;
      }),

    /** The last 200 matches, newest first. Empty if the player hides match data. */
    playerMatches: (accountId, { urgent } = {}) =>
      remember(`list:${accountId}`, LIST_TTL, () =>
        call(`/players/${accountId}/matches?limit=${LIST_LENGTH}&${LIST_FIELDS.map((f) => `project=${f}`).join('&')}`, { urgent }),
      ),

    /** `{ win, lose }` over all games of a player on a hero. */
    heroResults: (accountId, heroId) =>
      remember(`hero:${accountId}:${heroId}`, 10 * MINUTE, () => call(`/players/${accountId}/wl?hero_id=${heroId}`)),

    /** The newest matches of a player on a hero, however long ago. */
    heroMatches: (accountId, heroId, limit) =>
      remember(`heroMatches:${accountId}:${heroId}:${limit}`, 10 * MINUTE, () =>
        call(`/players/${accountId}/matches?hero_id=${heroId}&limit=${limit}`),
      ),

    /** Parsed matches never change, so they are fetched once. Unparsed ones may be parsed later. */
    match: (matchId, { urgent } = {}) =>
      remember(`match:${matchId}`, 5000, async () => {
        const file = `matches/${matchId}.json.gz`;
        const saved = await readCache(file);
        if (saved) return saved;
        const match = await call(`/matches/${matchId}`, { urgent });
        if (match.version != null) await writeCache(file, match);
        return match;
      }),

    requestParse: (matchId) => call(`/request/${matchId}`, { method: 'POST', cost: PARSE_COST }),
  };
}

export const openDota = createOpenDota();
