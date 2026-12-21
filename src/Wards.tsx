import { useQueries, useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { getJson } from '@/lib/api';
import { parseAccountId, type Hero } from '@/lib/opendota';
import { LANE, nowPeriod, toMinutes, toPeriod, type Choice } from '@/lib/period';
import { findPlaces, listedSpots, matchupGames, phaseGames, spotsIn, wardState, type Filter, type GameWards, type Phase } from '@/lib/wardHabits';
import {
  formatTimes, LANE_END, likelyOpponent, swapPosition, WARDERS, wardsFrom,
  type Enemy, type Lineup, type LineupPlayer, type Position, type Side, type Spot, type WardsResult,
} from '@/lib/wards';
import TimeRange from './TimeRange';
import WardMap, { Legend } from './WardMap';
import Winrates from './Winrates';

const COLORS: Record<Position, string> = { 1: '#4ade80', 2: '#fbbf24', 3: '#a3a3a3', 4: '#38bdf8', 5: '#f472b6' };
const POSITION_NAMES: Record<Position, string> = { 1: 'Pos 1', 2: 'Mid', 3: 'Pos 3', 4: 'Pos 4', 5: 'Pos 5' };
const ALL_POSITIONS: Position[] = [1, 2, 3, 4, 5];

type Row = { accountId: number | null; heroId?: number; name: string; position: Position; opponent: number | null };
type Props = {
  clock: number | null;
  /** The enemy side from the game itself, used when there is no bot. */
  enemySide: Side | null;
  onPick: (accountId: number) => void;
};

export default function Wards({ clock, enemySide, onPick }: Props) {
  const { data } = useQuery({
    queryKey: ['lineup'],
    queryFn: () => getJson<{ enabled: boolean; lineup: Lineup | null }>('/api/lineup'),
    refetchInterval: 5000,
    refetchIntervalInBackground: true,
    retry: false,
  });
  const lineup = data?.lineup;

  return (
    <section className="mt-8">
      <h2 className="text-lg font-semibold">Likely wards</h2>
      {lineup ? (
        <FromLineup key={lineup.enemies.map((e) => `${e.accountId}:${e.heroId}`).join()} lineup={lineup} clock={clock} onPick={onPick} />
      ) : (
        <>
          {data?.enabled && (
            <p className="mt-2 text-sm opacity-60">
              The enemy team appears about 3 minutes into a match, after all heroes are picked. Until then you can add players yourself.
            </p>
          )}
          <Manual key={enemySide} enemySide={enemySide} clock={clock} onPick={onPick} />
        </>
      )}
    </section>
  );
}

function FromLineup({ lineup, clock, onPick }: { lineup: Lineup; clock: number | null; onPick: Props['onPick'] }) {
  const [positions, setPositions] = useState(() => lineup.enemies.map((e, i) => e.position ?? ALL_POSITIONS[i]));
  const [opponents, setOpponents] = useState<Record<number, number | null>>({}); // chosen by hand

  const rows = lineup.enemies.map((enemy: Enemy, i): Row => ({
    ...enemy,
    position: positions[i],
    opponent: i in opponents ? opponents[i] : likelyOpponent(positions[i], lineup.allies),
  }));

  return (
    <Board
      side={lineup.side}
      rows={rows}
      opponents={lineup.allies}
      clock={clock}
      onPick={onPick}
      onPosition={(index, position) => {
        setPositions(swapPosition(positions, index, position));
        setOpponents({}); // the lanes changed, so start from the likely opponents again
      }}
      onOpponent={(index, opponent) => setOpponents({ ...opponents, [index]: opponent })}
    />
  );
}

function Manual({ enemySide, clock, onPick }: Props) {
  const [side, setSide] = useState<Side>(enemySide ?? 'radiant');
  const [rows, setRows] = useState<Row[]>([]);
  const [input, setInput] = useState('');
  const [error, setError] = useState('');

  function add(event: FormEvent) {
    event.preventDefault();
    const accountId = parseAccountId(input);
    if (accountId === null) return setError('That is not a Friend ID. It should be digits only.');
    if (rows.some((r) => r.accountId === accountId)) return setError('This player is already added.');
    const position = WARDERS.find((p) => !rows.some((r) => r.position === p)) ?? 5;
    setRows([...rows, { accountId, name: String(accountId), position, opponent: null }]);
    setInput('');
    setError('');
  }

  const change = (index: number, part: Partial<Row>) => setRows(rows.map((r, i) => (i === index ? { ...r, ...part } : r)));

  return (
    <>
      <form onSubmit={add} className="mt-3 flex flex-wrap gap-2">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Enemy Friend ID"
          aria-label="Enemy Friend ID"
          inputMode="numeric"
          className="h-8 min-w-0 flex-1 rounded-lg border border-input bg-transparent px-3 text-sm outline-ring"
        />
        <Select label="Enemy side" value={side} onChange={(value) => setSide(value as Side)}>
          <option value="radiant">Enemy is Radiant</option>
          <option value="dire">Enemy is Dire</option>
        </Select>
        <Button type="submit">Add</Button>
      </form>
      {error && <p className="mt-2 text-sm" role="alert">{error}</p>}
      {rows.length > 0 && (
        <Board
          side={side}
          rows={rows}
          clock={clock}
          onPick={onPick}
          onPosition={(index, position) => change(index, { position })}
          onOpponent={(index, opponent) => change(index, { opponent })}
          onRemove={(index) => setRows(rows.filter((_, i) => i !== index))}
        />
      )}
    </>
  );
}

type BoardProps = {
  side: Side;
  rows: Row[];
  /** The heroes to choose a lane opponent from. All heroes if not known. */
  opponents?: LineupPlayer[];
  clock: number | null;
  onPick: (accountId: number) => void;
  onPosition: (index: number, position: Position) => void;
  onOpponent: (index: number, opponent: number | null) => void;
  onRemove?: (index: number) => void;
};

function Board({ side, rows, opponents, clock, onPick, onPosition, onOpponent, onRemove }: BoardProps) {
  const [off, setOff] = useState<number[]>([]); // account IDs hidden on the map
  const [choice, setChoice] = useState<Choice>('now');
  const [sentries, setSentries] = useState(true);
  const heroes = useQuery({ queryKey: ['heroes'], queryFn: () => getJson<Hero[]>('/api/heroes'), staleTime: Infinity });
  const heroName = (id: number) => heroes.data?.find((h) => h.id === id)?.localized_name ?? `Hero ${id}`;
  const choices = (opponents?.map((p) => p.heroId) ?? heroes.data?.map((h) => h.id) ?? [])
    .map((id) => ({ id, name: heroName(id) }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const results = useQueries({
    queries: rows.map(({ accountId, position, opponent }) => ({
      queryKey: ['wards', accountId, side, position, opponent],
      queryFn: () =>
        getJson<WardsResult>(
          `/api/wards?accountId=${accountId}&side=${side}&position=${position}${opponent ? `&opponent=${opponent}` : ''}`,
        ),
      enabled: accountId !== null && WARDERS.includes(position),
      staleTime: 5 * 60_000,
      retry: false,
      refetchOnWindowFocus: false,
      refetchIntervalInBackground: true,
      refetchInterval: (query: { state: { data?: WardsResult; status: string } }) =>
        query.state.status === 'error' ? 5000 : query.state.data?.loading ? 500 : false,
    })),
  });

  const current: Choice = choice === 'now' && clock === null ? LANE : choice; // nothing to follow without a game
  const period = current === 'now' ? nowPeriod(clock!) : toPeriod(current);
  const inLane = period.from < LANE_END;
  const attackOf = (id: number) => heroes.data?.find((h) => h.id === id)?.attack_type;

  const entries = rows
    .map((row, index) => {
      const data = results[index].data;
      const own = { from: Math.max(period.from, wardsFrom(row.position)), to: period.to };
      const phases = (['lane', 'later'] as const).filter((p) => (p === 'lane' ? own.from < LANE_END : own.to > LANE_END));
      const habits = data ? phases.map((phase) => habitsOf(data.games, phase, row, attackOf)) : [];
      return {
        row, index, habits,
        result: results[index],
        warder: WARDERS.includes(row.position),
        shown: !off.includes(row.accountId ?? -1),
        tooEarly: own.from >= own.to,
        spots: habits
          .flatMap(({ places, games }) => spotsIn(places, games, own)) // each phase has only its own wards
          .filter((s) => sentries || s.kind === 'observer')
          .sort((a, b) => b.games - a.games || a.usualTime - b.usualTime),
      };
    })
    .sort((a, b) => order(a.row.position) - order(b.row.position));
  // From all games in the position: this hardly depends on the lane opponent, and the sample is larger.
  const openers = (inLane ? entries : [])
    .filter(({ row, warder }) => warder && row.position !== 1)
    .map(({ row, index, result }) => ({ row, index, games: (result.data?.games ?? []).filter((g) => g.position === row.position) }))
    .filter(({ games }) => games.length > 0);

  const layers = entries
    .filter(({ shown, warder }) => shown && warder)
    .map(({ row, index, spots }) => ({
      id: String(index),
      label: `${POSITION_NAMES[row.position]} ${row.heroId ? heroName(row.heroId) : row.name}`,
      position: row.position,
      color: COLORS[row.position],
      spots,
    }));

  return (
    <div className="mt-4 grid items-start gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <div>
        <TimeRange
          choice={current}
          minutes={current === 'now' ? toMinutes(period) : current}
          live={clock !== null}
          onChange={setChoice}
        />
        <label className="mb-2 flex w-fit items-center gap-2 text-sm">
          <input type="checkbox" checked={sentries} onChange={() => setSentries(!sentries)} className="size-4" />
          Show sentries
        </label>
        <WardMap layers={layers} clock={clock} />
        <Legend live={clock !== null} />
        {openers.length > 0 && (
          <div className="mt-4 text-sm">
            <p className="font-medium">Who places the first mid observer</p>
            <ul className="mt-1 flex flex-wrap gap-x-5 gap-y-1 tabular-nums">
              {openers.map(({ row, index, games }) => (
                <li key={index}>
                  <span className="font-medium" style={{ color: COLORS[row.position] }}>{POSITION_NAMES[row.position]}</span>
                  {` ${games.filter((g) => g.openedMid).length} of ${games.length} games`}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      <ul className="divide-y text-sm">
        {entries.map(({ row, index, result, habits, warder, shown, tooEarly, spots }) => (
          <li key={index} className="py-3">
            <div className="flex items-center gap-2">
              {warder && row.accountId !== null && (
                <input
                  type="checkbox"
                  checked={shown}
                  onChange={() => setOff(shown ? [...off, row.accountId!] : off.filter((id) => id !== row.accountId))}
                  aria-label={`Show ${row.name} on the map`}
                  className="size-4 shrink-0"
                  style={{ accentColor: COLORS[row.position] }}
                />
              )}
              <span className="min-w-0 flex-1 truncate">
                {row.heroId && <span className="font-medium">{heroName(row.heroId)} </span>}
                <span className={row.heroId ? 'opacity-60' : 'font-medium'}>{row.name}</span>
              </span>
              <Select
                label={`Position of ${row.name}`}
                value={row.position}
                onChange={(value) => onPosition(index, Number(value) as Position)}
              >
                {(onRemove ? WARDERS : ALL_POSITIONS).map((p) => (
                  <option key={p} value={p}>{POSITION_NAMES[p]}</option>
                ))}
              </Select>
            </div>
            <Winrates accountId={row.accountId} heroId={row.heroId} heroName={row.heroId ? heroName(row.heroId) : undefined} />
            {warder && (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                {inLane && row.position !== 1 && (
                  <Select
                    label={`Lane opponent of ${row.name}`}
                    value={row.opponent ?? ''}
                    onChange={(value) => onOpponent(index, value ? Number(value) : null)}
                  >
                    <option value="">Against anyone</option>
                    {choices.map((h) => (
                      <option key={h.id} value={h.id}>{`Against ${h.name}`}</option>
                    ))}
                  </Select>
                )}
                {row.accountId !== null && row.position === 4 && (
                  <Button variant="outline" size="sm" onClick={() => onPick(row.accountId!)}>Check mid visits</Button>
                )}
                {onRemove && <Button variant="ghost" size="sm" onClick={() => onRemove(index)}>Remove</Button>}
              </div>
            )}
            {warder && (
              <p className="mt-2 opacity-70" aria-live="polite">
                {row.accountId === null
                  ? 'This player is anonymous.'
                  : result.isError
                    ? result.error.message
                    : tooEarly
                      ? "The carry's wards are shown from 10:00."
                      : result.data
                        ? describe(result.data, habits, side, row, heroName, attackOf)
                        : 'Loading…'}
              </p>
            )}
            {shown && !tooEarly && habits.some((h) => h.games.length > 0) && (
              <SpotList spots={spots} position={row.position} clock={clock} />
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function SpotList({ spots, position, clock }: { spots: Spot[]; position: Position; clock: number | null }) {
  const { observers, sentries } = listedSpots(spots, position);
  const line = (spot: Spot, number?: number) => (
    <li key={`${spot.kind}:${spot.times[0]}:${spot.x}:${spot.y}`} className="flex gap-2">
      <span className="w-4 font-bold" style={{ color: COLORS[position] }}>{number ?? '◇'}</span>
      <span className="w-24">{formatTimes(spot)}</span>
      <span className="w-28">{spot.games} of {spot.of} games</span>
      <span className="opacity-70">
        {[spot.mid && 'mid', clock !== null && wardState(spot, clock) === 'up' && 'likely up'].filter(Boolean).join(', ')}
      </span>
    </li>
  );
  return (
    <div className="mt-2 space-y-2 tabular-nums">
      <div>
        <p className="opacity-60">{observers.length > 0 ? 'Observers' : 'No usual observer spots in these minutes.'}</p>
        <ol>{observers.map((spot, i) => line(spot, i + 1))}</ol>
      </div>
      {sentries.length > 0 && (
        <div>
          <p className="opacity-60">Sentries used twice or more</p>
          <ul>{sentries.map((spot) => line(spot))}</ul>
        </div>
      )}
    </div>
  );
}

type Habits = { phase: Phase; filter: Filter; games: GameWards[]; places: ReturnType<typeof findPlaces> };

// Grouping wards takes a while and the board renders every second, so it is done once per answer and matchup.
const habitsCache = new WeakMap<GameWards[], Map<string, Habits>>();

function habitsOf(all: GameWards[], phase: Phase, row: Row, attackOf: (id: number) => string | undefined): Habits {
  const cached = habitsCache.get(all) ?? new Map<string, Habits>();
  habitsCache.set(all, cached);
  const opponent = phase === 'lane' ? row.opponent : null; // the matchup only matters in the lane
  const attack = opponent === null ? '' : attackOf(opponent); // unknown until heroes load
  const key = [phase, row.position, opponent, attack].join(':');
  const hit = cached.get(key);
  if (hit) return hit;
  const { filter, games } = matchupGames(phaseGames(all, phase, row.position), opponent, attackOf);
  const habits = { phase, filter, games, places: findPlaces(games) };
  cached.set(key, habits);
  return habits;
}

const order = (position: Position) => [2, 4, 5, 1, 3].indexOf(position);

/** Says which games the spots come from, so a thin sample is not taken for a habit. */
function describe(
  data: WardsResult, habits: Habits[], side: Side, row: Row,
  heroName: (id: number) => string, attackOf: (id: number) => string | undefined,
): string {
  if (data.error) return data.error;
  if (data.hidden) return 'Match data hidden.';
  if (data.loading && data.loaded === 0 && !data.replays) return 'Loading…';

  const parts = habits.map(({ phase, filter, games }) => {
    const support = phase === 'later' && (row.position === 4 || row.position === 5);
    const position = support ? 'support' : POSITION_NAMES[row.position].toLowerCase();
    const where = `${side === 'radiant' ? 'Radiant' : 'Dire'} ${position} games`;
    const when = habits.length > 1 ? (phase === 'lane' ? 'Lane: ' : 'After 10:00: ') : '';
    if (!data.loading && games.length === 0) return `${when}No ${where} with ward data in the last 4 months.`;
    const against =
      phase === 'later' ? ''
      : filter === 'hero' ? ` against ${heroName(row.opponent!)}`
      : filter === 'attack' ? ` against ${attackOf(row.opponent!)?.toLowerCase()} heroes`
      : row.opponent ? ' against anyone (too few in this matchup)'
      : '';
    return `${when}${when ? 'from' : 'From'} ${games.length} ${where}${against}.`;
  });
  const progress =
    data.replays ? `Reading replays for more lane games: ${data.replays.read} of ${data.replays.total}…`
    : data.loading ? `Loaded ${data.loaded} of ${data.total}…`
    : data.failed ? `${data.failed} could not be read.`
    : '';
  return [...parts, progress].filter(Boolean).join(' ');
}

type SelectProps = { label: string; value: string | number; onChange: (value: string) => void; children: React.ReactNode };

function Select({ label, value, onChange, children }: SelectProps) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="h-8 max-w-full rounded-lg border border-input bg-background px-2 text-sm outline-ring"
    >
      {children}
    </select>
  );
}
