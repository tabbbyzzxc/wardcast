import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { getJson } from '@/lib/api';
import { formatClock } from '@/lib/wards';
import Wards from './Wards';
import Pos4Check from './Pos4Check';

type GameState = {
  accountId: string | null;
  matchId: string | null;
  gameState: string | null;
  clockTime: number | null;
  team: string | null;
  hero: string | null;
  receivedAt: number;
} | null;

// The first wards are placed before the horn, in the pre-game.
const LIVE_STATES = ['DOTA_GAMERULES_STATE_PRE_GAME', 'DOTA_GAMERULES_STATE_GAME_IN_PROGRESS'];

export default function App() {
  const [picked, setPicked] = useState<number>();
  const { data, error, dataUpdatedAt } = useQuery({
    queryKey: ['gsi-state'],
    queryFn: () => getJson<GameState>('/state'),
    refetchInterval: 1000,
    refetchIntervalInBackground: true,
    retry: false,
  });

  const age = data ? Math.max(0, Math.round((dataUpdatedAt - data.receivedAt) / 1000)) : 0;
  const status = error
    ? error instanceof TypeError ? 'Server not reachable' : error.message
    : !data
      ? 'Waiting for Dota…'
      : age < 60
        ? 'Connected to Dota'
        : `No update for ${age}s`;

  const live = data && age < 60 && LIVE_STATES.includes(data.gameState ?? '');
  const enemySide = data?.team === 'radiant' ? 'dire' : data?.team === 'dire' ? 'radiant' : null;

  const rows: [string, string | null | undefined][] = [
    ['Game clock', data?.clockTime == null ? null : formatClock(data.clockTime)],
    ['Match ID', data?.matchId],
    ['Game state', data?.gameState],
    ['Your side', data?.team],
    ['Your hero', data?.hero],
    ['Your account ID', data?.accountId],
  ];

  return (
    <main className="mx-auto max-w-5xl p-6">
      <h1 className="text-2xl font-bold">Dota Ward Tracker</h1>
      <p className="mt-1 text-sm opacity-60">{status}</p>
      <Wards clock={live ? data.clockTime : null} enemySide={enemySide} onPick={setPicked} />
      <div className="max-w-xl">
        <Pos4Check key={picked} initialId={picked} />
      </div>
      {data && (
        <dl className="mt-8 grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1 text-sm">
          {rows.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="opacity-60">{label}</dt>
              <dd>{value ?? '—'}</dd>
            </div>
          ))}
        </dl>
      )}
    </main>
  );
}
