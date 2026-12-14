import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import EnemyTeam from './EnemyTeam';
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

function formatClock(seconds: number | null) {
  if (seconds == null) return null;
  const s = Math.abs(seconds);
  return `${seconds < 0 ? '-' : ''}${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

async function fetchState(): Promise<GameState> {
  const res = await fetch('/state');
  if (!res.ok) throw new Error(`state request failed: ${res.status}`);
  return res.json();
}

export default function App() {
  const [picked, setPicked] = useState<number>();
  const { data, isError, dataUpdatedAt } = useQuery({
    queryKey: ['gsi-state'],
    queryFn: fetchState,
    refetchInterval: 1000,
    refetchIntervalInBackground: true,
    retry: false,
  });

  const age = data ? Math.max(0, Math.round((dataUpdatedAt - data.receivedAt) / 1000)) : 0;
  const status = isError
    ? 'Server not reachable'
    : !data
      ? 'Waiting for Dota…'
      : age < 60
        ? 'Connected to Dota'
        : `No update for ${age}s`;

  const rows: [string, string | null | undefined][] = [
    ['Game clock', formatClock(data?.clockTime ?? null)],
    ['Match ID', data?.matchId],
    ['Game state', data?.gameState],
    ['Your side', data?.team],
    ['Your hero', data?.hero],
    ['Your account ID', data?.accountId],
  ];

  return (
    <main className="mx-auto max-w-xl p-8">
      <h1 className="text-2xl font-bold">Dota Ward Tracker</h1>
      <p className="my-4">{status}</p>
      {data && (
        <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1">
          {rows.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="opacity-60">{label}</dt>
              <dd>{value ?? '—'}</dd>
            </div>
          ))}
        </dl>
      )}
      <EnemyTeam onPick={setPicked} />
      <Pos4Check key={picked} initialId={picked} />
    </main>
  );
}
