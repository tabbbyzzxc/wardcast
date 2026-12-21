import { useQuery } from '@tanstack/react-query';
import { getJson } from '@/lib/api';
import { formatRecord, type GameRecord, type Winrates as Result } from '@/lib/winrates';

type Props = { accountId: number | null; heroId?: number; heroName?: string };

/** One line: the last games on any hero, then the last and all games on the picked hero. */
export default function Winrates({ accountId, heroId, heroName }: Props) {
  const { data, error } = useQuery({
    queryKey: ['winrates', accountId, heroId],
    queryFn: () => getJson<Result>(`/api/winrates?accountId=${accountId}${heroId ? `&heroId=${heroId}` : ''}`),
    enabled: accountId !== null,
    staleTime: 10 * 60_000,
    refetchOnWindowFocus: false,
    refetchIntervalInBackground: true,
    refetchInterval: (query) => (query.state.status === 'error' ? 10_000 : false),
    retry: false,
  });

  let text = 'Loading winrates…';
  if (accountId === null) text = 'Winrates unknown: this player is anonymous.';
  else if (error) text = `Winrates: ${error.message}`;
  else if (data?.hidden) text = 'Winrates unknown: match data hidden.';
  else if (data?.recent) {
    const last = ({ won, played }: GameRecord) => `last ${played} games: won ${won}`;
    const hero = [
      data.heroRecent && data.heroRecent.played > 0 && last(data.heroRecent),
      data.hero ? `all time: ${formatRecord(data.hero)}` : 'all time could not be loaded',
    ];
    text = `All heroes, ${last(data.recent)}`;
    if (heroId) text += ` · ${heroName}, ${hero.filter(Boolean).join(', ')}`;
  }
  return <p className="mt-1 tabular-nums">{text}</p>;
}
