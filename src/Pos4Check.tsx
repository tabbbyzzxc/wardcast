import { useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import ParseMore from './ParseMore';
import { loadReport, parseAccountId, type Game } from '@/lib/opendota';
import { IN_MID_SECONDS, useReplays, type ReplayResult } from '@/lib/replays';
import { WINDOWS } from '@/lib/pos4';

export default function Pos4Check({ initialId }: { initialId?: number }) {
  const [input, setInput] = useState(initialId ? String(initialId) : '');
  const [accountId, setAccountId] = useState<number | null>(initialId ?? null);
  const [invalid, setInvalid] = useState(false);
  const [progress, setProgress] = useState('');

  const report = useQuery({
    queryKey: ['pos4', accountId],
    queryFn: () =>
      loadReport(accountId!, (checked, found) => setProgress(`Checked ${checked} matches, ${found} as pos 4…`)),
    enabled: accountId !== null,
    staleTime: 5 * 60_000,
    retry: false,
    refetchOnWindowFocus: false,
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    const id = parseAccountId(input);
    setInvalid(id === null);
    setProgress('');
    if (id === null) return;
    if (id === accountId) void report.refetch();
    else setAccountId(id);
  }

  return (
    <section className="mt-8">
      <h2 className="text-lg font-semibold">Pos 4: minutes 4 and 6</h2>
      <form onSubmit={submit} className="mt-3 flex gap-2">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Friend ID"
          aria-label="Friend ID"
          inputMode="numeric"
          className="h-8 min-w-0 flex-1 rounded-lg border border-input bg-transparent px-3 text-sm outline-ring"
        />
        <Button type="submit" disabled={report.isFetching}>Check</Button>
      </form>

      <div className="mt-3 text-sm" aria-live="polite">
        {invalid && <p>That is not a Friend ID. It should be digits only.</p>}
        {!invalid && report.isFetching && <p>{progress || 'Loading matches…'}</p>}
        {!invalid && report.isError && <p>{report.error.message}</p>}
      </div>

      {!invalid && report.data && !report.isFetching && <Results key={accountId} accountId={accountId!} {...report.data} />}
      {!invalid && accountId !== null && report.data && report.data.listed > 0 && (
        <ParseMore key={accountId} accountId={accountId} />
      )}
    </section>
  );
}

/** What the replay shows for one window of one game. */
function ReplayLine({ result, index }: { result?: ReplayResult; index: number }) {
  if (!result || result.status === 'none') return null;
  if (result.status === 'failed') return <div className="text-xs">replay: {result.error}</div>;
  if (result.status !== 'ready') return <div className="text-xs">replay: {result.status}…</div>;
  const { seconds } = result.windows[index];
  return <div className="text-xs">replay: {seconds > 0 ? `in mid ${seconds}s` : 'not in mid'}</div>;
}

type ResultsProps = { accountId: number; games: Game[]; checked: number; listed: number };

function Results({ accountId, games, checked, listed }: ResultsProps) {
  const [useReplay, setUseReplay] = useState(false);
  const replays = useReplays(accountId, games.map((g) => g.matchId), useReplay);
  const ready = replays.flatMap((r) => (r.data?.status === 'ready' ? [r.data] : []));
  const failed = replays.filter((r) => r.data?.status === 'failed' || r.isError).length;

  if (listed === 0) return <p className="mt-3 text-sm">No public matches. The player may have match data hidden.</p>;
  if (games.length === 0) {
    return <p className="mt-3 text-sm">No pos 4 games found in {checked} parsed matches.</p>;
  }

  return (
    <>
      <div className="mt-4 grid grid-cols-2 gap-3">
        {WINDOWS.map(({ minute }, i) => (
          <div key={minute} className="rounded-lg border p-3">
            <div className="text-sm opacity-60">Minute {minute}, involved mid</div>
            <div className="text-2xl font-bold">
              {games.filter((g) => g.windows[i].helped).length} of {games.length}
            </div>
            {ready.length > 0 && (
              <div className="text-sm">
                Replays: in mid {ready.filter((r) => r.windows[i].seconds >= IN_MID_SECONDS).length} of {ready.length}
              </div>
            )}
          </div>
        ))}
      </div>
      <div className="mt-4 text-sm">
        <Button variant="outline" onClick={() => setUseReplay(true)} disabled={useReplay}>
          Check replays
        </Button>
        <p className="mt-2" aria-live="polite">
          {useReplay
            ? `${ready.length} of ${games.length} replays read${failed ? `, ${failed} failed` : ''}.`
            : `Shows the real time spent in mid. The server downloads about 60 MB per ranked game, more for pro games.`}
        </p>
      </div>
      <table className="mt-4 w-full text-left text-sm">
        <thead>
          <tr className="opacity-60">
            <th className="py-1 font-normal">Game</th>
            {WINDOWS.map(({ minute }) => (
              <th key={minute} className="py-1 font-normal">Minute {minute}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {games.map((game, row) => (
            <tr key={game.matchId} className="border-t align-top">
              <td className="py-1 pr-3">
                <a className="underline" href={`https://www.opendota.com/matches/${game.matchId}`} target="_blank" rel="noreferrer">
                  {game.hero}
                </a>
              </td>
              {game.windows.map((w, i) => (
                <td key={w.minute} className="py-1 pr-3">
                  <div className={w.helped ? 'font-semibold' : 'opacity-60'}>{w.events.join(', ') || 'nothing logged'}</div>
                  <ReplayLine result={replays[row]?.data} index={i} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-3 text-xs opacity-60">
        Counts mid-side runes, and kills, assists and deaths near mid. Where a fight's spot is unknown, it counts only if the enemy mid was in it.
        A visit where nothing happens is not logged. Checked {checked} matches.
      </p>
    </>
  );
}
