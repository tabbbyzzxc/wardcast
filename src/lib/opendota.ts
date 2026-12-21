import { getJson, postJson } from './api';
import { analyse, hasLogs, isPos4, registerHeroes, type Match, type WindowResult } from './pos4';

const WANTED_GAMES = 10;
const MAX_MATCHES = 25;

/** Accepts a Friend ID (account ID) or a 64-bit Steam ID. */
export function parseAccountId(input: string): number | null {
  const text = input.trim();
  if (!/^\d{1,17}$/.test(text)) return null;
  const value = BigInt(text);
  const id = value > 76561197960265728n ? value - 76561197960265728n : value;
  return id > 0n && id < 4294967295n ? Number(id) : null;
}

export type Hero = { id: number; name: string; localized_name: string; attack_type: string };
type Listed = { match_id: number; version: number | null; start_time: number };

const listMatches = async (accountId: number) =>
  (await getJson<Listed[]>(`/api/players/${accountId}/matches`)).slice(0, 50);

export type Game = { matchId: number; hero: string; windows: WindowResult[] };
export type Report = { games: Game[]; checked: number; listed: number };

export async function loadReport(accountId: number, onProgress: (checked: number, found: number) => void): Promise<Report> {
  const [heroes, list] = await Promise.all([
    getJson<Hero[]>('/api/heroes'),
    listMatches(accountId),
  ]);
  registerHeroes(heroes);
  const names = new Map(heroes.map((h) => [h.id, h.localized_name]));
  const heroName = (id: number) => names.get(id) ?? 'unknown hero';

  const parsed = list.filter((m) => m.version != null).slice(0, MAX_MATCHES);
  const games: Game[] = [];
  let checked = 0;

  for (const { match_id } of parsed) {
    if (games.length >= WANTED_GAMES) break;
    const match = await getJson<Match>(`/api/matches/${match_id}`);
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
  const list = await listMatches(accountId);
  const oldest = Date.now() / 1000 - REPLAY_DAYS * 86400;
  const waiting = list.filter((m) => m.version == null && m.start_time >= oldest && !requested.has(m.match_id));

  let sent = 0;
  for (const { match_id } of waiting.slice(0, PER_CLICK)) {
    try {
      await postJson('/api/parse-requests', { matchId: match_id });
    } catch {
      continue;
    }
    requested.add(match_id);
    sent++;
  }
  if (sent === 0 && waiting.length > 0) {
    throw new Error('OpenDota did not accept the request. Try again in a minute.');
  }
  return { sent, remaining: waiting.length - sent };
}
