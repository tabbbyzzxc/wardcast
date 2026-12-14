import { useMutation } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { requestParsing } from '@/lib/opendota';

export default function ParseMore({ accountId }: { accountId: number }) {
  const parse = useMutation({ mutationFn: () => requestParsing(accountId) });

  return (
    <div className="mt-4 text-sm">
      <Button variant="outline" onClick={() => parse.mutate()} disabled={parse.isPending}>
        {parse.isPending ? 'Asking OpenDota…' : 'Parse more matches'}
      </Button>
      <p className="mt-2" aria-live="polite">
        {parse.isError && parse.error.message}
        {parse.data && parse.data.sent === 0 && 'No unparsed matches from the last 14 days are left to ask for.'}
        {parse.data && parse.data.sent > 0 &&
          `Asked for ${parse.data.sent} matches. Wait a few minutes, then press Check again.` +
            (parse.data.remaining > 0 ? ` ${parse.data.remaining} more can be requested.` : '')}
      </p>
    </div>
  );
}
