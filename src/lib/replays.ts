import { useQueries } from '@tanstack/react-query';
import { getJson, postJson } from './api';

export type ReplayResult =
  | { status: 'none' | 'queued' | 'downloading' | 'parsing' }
  | { status: 'failed'; error?: string }
  | { status: 'ready'; windows: { minute: number; seconds: number }[] };

/** Shorter stays are someone clipping the edge of mid. */
export const IN_MID_SECONDS = 5;

async function load(matchId: number, accountId: number): Promise<ReplayResult> {
  const current = await getJson<ReplayResult>(`/api/replays/${matchId}?accountId=${accountId}`);
  if (current.status !== 'none') return current;
  return (await postJson('/api/replays', { matchId, accountId })).json();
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
