// What a position 4 did around the minute 4 and minute 6 runes, from OpenDota's timed logs.

export type Player = {
  account_id?: number | null;
  player_slot: number;
  hero_id: number;
  lane_role?: number | null;
  lh_t?: number[] | null;
  runes_log?: { time: number; key: string }[] | null;
  kills_log?: { time: number; key: string }[] | null;
  assists_log?: { time: number; key: string }[] | null;
  deaths_log?: { time: number; key: string }[] | null;
};

/** Fights with 3+ deaths. Its players are in the same order as the match's. */
export type Teamfight = {
  start: number;
  end: number;
  players: { deaths_pos?: Record<string, Record<string, number>> }[];
};

export type Match = { match_id: number; duration: number; players: Player[]; teamfights?: Teamfight[] | null };

export const WINDOWS = [
  { minute: 4, from: 210, to: 270 },
  { minute: 6, from: 330, to: 390 },
] as const;

// Rune type ids. Bounty (5) and wisdom (8) do not spawn by mid, so they are not counted.
const RUNE_NAMES: Record<string, string> = {
  '0': 'double damage', '1': 'haste', '2': 'illusion', '3': 'invisibility', '4': 'regen',
  '5': 'bounty', '6': 'arcane', '7': 'water', '8': 'wisdom', '9': 'shield',
};
const MID_RUNES = new Set(['0', '1', '2', '3', '4', '6', '7', '9']);

export type WindowResult = { minute: number; helped: boolean; events: string[] };

const isRadiant = (p: Player) => p.player_slot < 128;
const farm = (p: Player) => p.lh_t?.[10] ?? p.lh_t?.at(-1) ?? 0;

/** The two lowest-farm players are the supports; the one outside the safe lane is the 4. */
export function isPos4(match: Match, player: Player): boolean {
  const [a, b] = match.players
    .filter((p) => isRadiant(p) === isRadiant(player))
    .sort((x, y) => farm(x) - farm(y));
  if (player !== a && player !== b) return false;
  const other = player === a ? b : a;
  const safe = player.lane_role === 1;
  if (safe !== (other.lane_role === 1)) return !safe;
  return farm(player) > farm(other);
}

// Map coordinates run from about 64 to 192, with the middle of mid lane at 128,128.
const MID_RADIUS = 32;

/** Where a hero died around `time`: only known if it happened in a team fight. */
function diedNearMid(match: Match, victim: Player, time: number): boolean | undefined {
  const fight = match.teamfights?.find((f) => time >= f.start && time <= f.end);
  const spots = Object.entries(fight?.players[match.players.indexOf(victim)]?.deaths_pos ?? {})
    .flatMap(([x, ys]) => Object.keys(ys).map((y) => [Number(x), Number(y)]));
  if (spots.length === 0) return undefined;
  return spots.some(([x, y]) => Math.hypot(x - 128, y - 128) <= MID_RADIUS);
}

function midOf(match: Match, radiant: boolean, exclude: Player): Player | undefined {
  return match.players
    .filter((p) => p !== exclude && isRadiant(p) === radiant && p.lane_role === 2)
    .sort((a, b) => farm(b) - farm(a))[0];
}

export function hasLogs(p: Player): boolean {
  return [p.lh_t, p.runes_log, p.kills_log, p.assists_log, p.deaths_log].every(Array.isArray);
}

export function analyse(
  match: Match,
  player: Player,
  heroName: (heroId: number) => string,
): WindowResult[] {
  const enemyMid = midOf(match, !isRadiant(player), player);

  return WINDOWS.map(({ minute, from, to }) => {
    const inWindow = (e: { time: number }) => e.time >= from && e.time <= to;
    const events: string[] = [];
    let helped = false;

    // A known spot decides. Without one, only a fight with the enemy mid is assumed to be mid.
    function judge(label: string, nearMid: boolean | undefined, involvesEnemyMid: boolean) {
      if (nearMid ?? involvesEnemyMid) helped = true;
      const note = nearMid === false ? ' (away from mid)'
        : nearMid === true ? ''
        : involvesEnemyMid ? ' (spot unknown)' : ' (spot unknown, not counted)';
      events.push(label + note);
    }

    for (const rune of (player.runes_log ?? []).filter(inWindow)) {
      events.push(`took ${RUNE_NAMES[rune.key] ?? 'a'} rune`);
      if (MID_RUNES.has(rune.key)) helped = true;
    }

    const fights = [
      ...(player.kills_log ?? []).map((e) => ({ ...e, verb: 'killed' })),
      ...(player.assists_log ?? []).map((e) => ({ ...e, verb: 'assisted on' })),
    ].filter(inWindow);
    for (const fight of fights) {
      const victim = match.players.find((p) => p.hero_id === heroIdOf(fight.key));
      if (!victim) continue;
      judge(`${fight.verb} ${heroName(victim.hero_id)}`, diedNearMid(match, victim, fight.time), victim === enemyMid);
    }

    for (const death of (player.deaths_log ?? []).filter(inWindow)) {
      const killedByEnemyMid = !!enemyMid && heroIdOf(death.key) === enemyMid.hero_id;
      const nearMid = diedNearMid(match, player, death.time);
      if (nearMid || killedByEnemyMid) {
        judge(killedByEnemyMid ? 'died to the enemy mid' : 'died near mid', nearMid, killedByEnemyMid);
      }
    }

    return { minute, helped, events };
  });
}

// Logs name heroes as "npc_dota_hero_x"; the caller registers the ids for those names.
const heroIds = new Map<string, number>();
export function registerHeroes(heroes: { id: number; name: string }[]) {
  for (const hero of heroes) heroIds.set(hero.name, hero.id);
}
function heroIdOf(npcName: string): number | undefined {
  return heroIds.get(npcName);
}
