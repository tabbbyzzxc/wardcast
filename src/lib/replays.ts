import { useQueries } from '@tanstack/react-query';

export type ReplayResult =
  | { status: 'none' | 'queued' | 'downloading' | 'parsing' }
  | { status: 'failed'; error?: string }
  | { status: 'ready'; windows: { minute: number; seconds: number }[] };

/** Shorter stays are someone clipping the edge of mid. */
export const IN_MID_SECONDS = 5;

async function read(res: Response): Promise<ReplayResult> {
  if (!res.ok) throw new Error(`The server did not answer (${res.status}).`);
  return res.json();
}

async function load(matchId: number, accountId: number): Promise<ReplayResult> {
  const current = await read(await fetch(`/api/replays/${matchId}?accountId=${accountId}`));
  if (current.status !== 'none') return current;
  return read(
    await fetch('/api/replays', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ matchId, accountId }),
    }),
  );
}

export function useReplays(accountId: number, matchIds: number[], enabled: boolean) {
  return useQueries({
    queries: matchIds.map((matchId) => ({
      queryKey: ['replay', accountId, matchId],
      queryFn: () => load(matchId, accountId),
      enabled,
      retry: false,
      refetchOnWindowFocus: false,
      refetchIntervalInBackground: true,
      refetchInterval: (query: { state: { data?: ReplayResult } }) => {
        const status = query.state.data?.status;
        return status === 'ready' || status === 'failed' ? false : 2000;
      },
    })),
  });
}
