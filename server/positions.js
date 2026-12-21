// Which position (1 to 5) each player plays: exactly for a finished match, as a guess for a live one.
const POSITIONS = [1, 2, 3, 4, 5];
const SUPPORT_HITS = 3.5; // last hits per minute over a whole game; supports stay below this
const SMOOTHING = 2; // extra games spread over all positions, so a small sample is not taken as certain

export const sideOf = (playerSlot) => (playerSlot < 128 ? 'radiant' : 'dire');
export const farmAt10 = (p) => p.lh_t?.[10] ?? p.lh_t?.at(-1) ?? 0;

/**
 * Positions in a parsed match, as a map from player slot to position.
 * The two lowest farms at minute 10 are the supports, and the one outside the safe lane is the 4.
 */
export function matchPositions(match) {
  const result = new Map();
  for (const side of ['radiant', 'dire']) {
    const team = match.players.filter((p) => sideOf(p.player_slot) === side).sort((a, b) => farmAt10(a) - farmAt10(b));
    if (team.length !== 5) continue;
    const [low, high, ...cores] = team;
    const lowSafe = low.lane_role === 1;
    const lowIsFive = lowSafe !== (high.lane_role === 1) ? lowSafe : true;
    result.set(low.player_slot, lowIsFive ? 5 : 4);
    result.set(high.player_slot, lowIsFive ? 4 : 5);

    const mid = cores.findLast((p) => p.lane_role === 2);
    if (mid) result.set(mid.player_slot, 2);
    const sides = cores.filter((p) => p !== mid);
    if (sides.length !== 2) continue; // nobody in mid: leave the cores unknown
    const [less, more] = sides;
    const lessIsCarry = less.lane_role === 1 && more.lane_role !== 1;
    result.set(less.player_slot, lessIsCarry ? 1 : 3);
    result.set(more.player_slot, lessIsCarry ? 3 : 1);
  }
  return result;
}

/** The position in one entry of a player's match list, or null if OpenDota did not parse that match. */
export function listedPosition({ version, lane_role: lane, last_hits: hits, duration }) {
  if (version == null || !lane || !duration) return null;
  if (hits / (duration / 60) < SUPPORT_HITS) return lane === 1 ? 5 : 4;
  return lane === 2 ? 2 : lane === 1 ? 1 : 3;
}

const normalise = (weights) => {
  const sum = weights.reduce((a, b) => a + b, 0);
  return weights.map((w) => w / sum);
};

function playerShares(matches) {
  const games = POSITIONS.map(() => SMOOTHING / 5);
  for (const match of matches) {
    const position = listedPosition(match);
    if (position) games[position - 1]++;
  }
  return normalise(games);
}

/** `lanes` is how often the hero goes to each lane, `roles` is OpenDota's list for the hero. */
function heroShares(lanes, roles = []) {
  const safe = (lanes?.[1] ?? 0) + 1;
  const mid = (lanes?.[2] ?? 0) + 1;
  const off = (lanes?.[3] ?? 0) + 1;
  const support = roles.includes('Support') ? (roles.includes('Carry') ? 0.5 : 0.85) : 0.1;
  const core = 1 - support;
  const total = safe + mid + off;
  return [
    (core * safe) / total,
    mid / total,
    (core * off) / total,
    (support * (off + mid / 2)) / total,
    (support * (safe + mid / 2)) / total,
  ].map((share) => share + 0.02);
}

function* permutations(items) {
  if (items.length <= 1) return yield items;
  for (const [i, item] of items.entries()) {
    for (const rest of permutations(items.toSpliced(i, 1))) yield [item, ...rest];
  }
}

/**
 * Gives every player of a team a different position.
 * `team` has { heroId, matches }, `heroes` is OpenDota's hero list, `laneRoles` is games per hero and lane.
 * The confidence is the share of all possible lineups, by weight, where the player has that position.
 */
export function guessPositions(team, { heroes, laneRoles }) {
  const roles = new Map(heroes.map((h) => [h.id, h.roles]));
  const shares = team.map(({ heroId, matches = [] }) => {
    const hero = heroShares(laneRoles[heroId], roles.get(heroId));
    return normalise(playerShares(matches).map((share, i) => share * hero[i]));
  });

  let total = 0;
  let best = { weight: -1 };
  const seen = team.map(() => POSITIONS.map(() => 0));
  for (const order of permutations(POSITIONS)) {
    const weight = shares.reduce((product, share, i) => product * share[order[i] - 1], 1);
    total += weight;
    shares.forEach((_, i) => (seen[i][order[i] - 1] += weight));
    if (weight > best.weight) best = { weight, order };
  }
  return team.map((_, i) => ({ position: best.order[i], confidence: seen[i][best.order[i] - 1] / total }));
}
