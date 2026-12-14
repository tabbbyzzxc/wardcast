import { analyse, hasLogs, isPos4, registerHeroes, type Match, type WindowResult } from './pos4';

const API = 'https://api.opendota.com/api';
const WANTED_GAMES = 10;
const MAX_MATCHES = 25; // keeps one lookup well under the free 60 requests a minute

async function get<T>(path: string): Promise<T> {
  const res = await fetch(API + path);
  if (res.status === 429) throw new Error('OpenDota rate limit reached. Try again in a minute.');
  if (!res.ok) throw new Error(`OpenDota request failed (${res.status}).`);
  return res.json();
}

const matchCache = new Map<number, Match>();

/** Accepts a Friend ID (account ID) or a 64-bit Steam ID. */
export function parseAccountId(input: string): number | null {
  const text = input.trim();
  if (!/^\d{1,17}$/.test(text)) return null;
  const value = BigInt(text);
  const id = value > 76561197960265728n ? value - 76561197960265728n : value;
  return id > 0n && id < 4294967295n ? Number(id) : null;
}

export type Game = { matchId: number; hero: string; windows: WindowResult[] };
export type Report = { games: Game[]; checked: number; listed: number };

export async function loadReport(accountId: number, onProgress: (checked: number, found: number) => void): Promise<Report> {
  const [heroes, list] = await Promise.all([
    get<{ id: number; name: string; localized_name: string }[]>('/heroes'),
    get<{ match_id: number; version: number | null }[]>(`/players/${accountId}/matches?limit=50&project=version`),
  ]);
  registerHeroes(heroes);
  const names = new Map(heroes.map((h) => [h.id, h.localized_name]));
  const heroName = (id: number) => names.get(id) ?? 'unknown hero';

  const parsed = list.filter((m) => m.version != null).slice(0, MAX_MATCHES);
  const games: Game[] = [];
  let checked = 0;

  for (const { match_id } of parsed) {
    if (games.length >= WANTED_GAMES) break;
    const match = matchCache.get(match_id) ?? (await get<Match>(`/matches/${match_id}`));
    matchCache.set(match_id, match);
    checked++;
    const player = match.players.find((p) => p.account_id === accountId);
    if (player && match.duration >= 390 && hasLogs(player) && isPos4(match, player)) {
      games.push({ matchId: match_id, hero: heroName(player.hero_id), windows: analyse(match, player, heroName) });
    }
    onProgress(checked, games.length);
  }

  return { games, checked, listed: list.length };
}

// Valve keeps replays for about two weeks, so older matches usually cannot be parsed any more.
const REPLAY_DAYS = 14;
const PER_CLICK = 5; // each request counts as 10 calls against the free limit of 60 a minute

const requested = new Set<number>();

export type ParseResult = { sent: number; remaining: number };

/** Asks OpenDota to parse the newest unparsed matches. Parsing happens later, on their side. */
export async function requestParsing(accountId: number): Promise<ParseResult> {
  const list = await get<{ match_id: number; version: number | null; start_time: number }[]>(
    `/players/${accountId}/matches?limit=50&project=version&project=start_time`,
  );
  const oldest = Date.now() / 1000 - REPLAY_DAYS * 86400;
  const waiting = list.filter((m) => m.version == null && m.start_time >= oldest && !requested.has(m.match_id));

  let sent = 0;
  for (const { match_id } of waiting.slice(0, PER_CLICK)) {
    const res = await fetch(`${API}/request/${match_id}`, { method: 'POST' });
    if (res.status === 429) break;
    if (!res.ok) continue;
    requested.add(match_id);
    sent++;
  }
  if (sent === 0 && waiting.length > 0) {
    throw new Error('OpenDota did not accept the request. Try again in a minute.');
  }
  return { sent, remaining: waiting.length - sent };
}
