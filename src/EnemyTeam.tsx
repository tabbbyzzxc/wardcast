import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';

type Enemy = { accountId: number | null; heroId: number; name: string };
type Lineup = { enabled: boolean; enemies: Enemy[] | null };

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`request failed: ${res.status}`);
  return res.json();
}

/** The enemy team from the friend bot. Shows nothing for users without the bot. */
export default function EnemyTeam({ onPick }: { onPick: (accountId: number) => void }) {
  const { data } = useQuery({
    queryKey: ['lineup'],
    queryFn: () => getJson<Lineup>('/api/lineup'),
    refetchInterval: 5000,
    refetchIntervalInBackground: true,
    retry: false,
  });
  const heroes = useQuery({
    queryKey: ['heroes'],
    queryFn: () => getJson<{ id: number; localized_name: string }[]>('https://api.opendota.com/api/heroes'),
    enabled: Boolean(data?.enemies),
    staleTime: Infinity,
  });

  if (!data?.enabled) return null;

  return (
    <section className="mt-8">
      <h2 className="text-lg font-semibold">Enemy team</h2>
      {!data.enemies && (
        <p className="mt-2 text-sm opacity-60">Appears about 3 minutes into a match, after all heroes are picked.</p>
      )}
      <ul className="mt-2 divide-y text-sm">
        {data.enemies?.map((enemy) => (
          <li key={enemy.heroId} className="flex items-center gap-3 py-2">
            <span className="w-32 shrink-0 truncate font-medium">
              {heroes.data?.find((h) => h.id === enemy.heroId)?.localized_name ?? `Hero ${enemy.heroId}`}
            </span>
            <span className="min-w-0 flex-1 truncate opacity-60">{enemy.name}</span>
            {enemy.accountId && (
              <Button variant="outline" size="sm" onClick={() => onPick(enemy.accountId!)}>
                Check pos 4
              </Button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
