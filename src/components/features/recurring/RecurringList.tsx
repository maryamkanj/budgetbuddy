'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Pause, Play, Repeat, Trash2 } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { DeleteConfirmModal } from '@/components/common/DeleteConfirmModal';
import { useCategories } from '@/providers/CategoryProvider';
import { formatCurrency } from '@/lib/utils/financial';
import { formatDateOnly } from '@/lib/utils/date';
import { nextDueDate } from '@/lib/utils/recurring';
import { deleteRecurringAction, setRecurringPausedAction, type RecurringListItem } from '@/lib/actions/recurring';
import type { WalletWithBalance } from '@/lib/utils/wallets';
import { TYPE_LABEL } from '@/lib/utils/transactionFilters';
import { TYPE_TONE } from '@/components/features/transactions/typeTone';

/** The user's repeating transactions, with pause/resume and delete. Hidden when there are none. */
export function RecurringList({ rules, wallets, today }: { rules: RecurringListItem[]; wallets: WalletWithBalance[]; today: string }) {
  const router = useRouter();
  const { categories } = useCategories();
  const [busy, setBusy] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<RecurringListItem | null>(null);

  if (rules.length === 0) return null;

  const walletById = new Map(wallets.map(w => [w.id, w]));
  const categoryName = new Map(categories.map(c => [c.id, c.name]));

  const title = (r: RecurringListItem) =>
    r.salary_id ? `Salary: ${r.salary_name}` : (r.note || categoryName.get(r.category_id ?? '') || TYPE_LABEL[r.type]);

  const togglePause = async (r: RecurringListItem) => {
    setBusy(r.id);
    const result = await setRecurringPausedAction(r.id, !r.paused);
    setBusy(null);
    if (!result.success) {
      toast.error(result.error);
      return;
    }
    toast.success(r.paused ? 'Repeating transaction resumed' : 'Repeating transaction paused');
    router.refresh();
  };

  const confirmDelete = async () => {
    if (!toDelete) return;
    const result = await deleteRecurringAction(toDelete.id);
    if (!result.success) {
      toast.error(result.error);
      return;
    }
    setToDelete(null);
    toast.success('Repeating transaction deleted');
    router.refresh();
  };

  return (
    <Card className="mb-8 border-border shadow-sm" data-testid="recurring-list">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-lg">
          <Repeat className="h-5 w-5 text-primary-text" aria-hidden="true" />
          Repeating
        </CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="divide-y divide-border/60">
          {rules.map(r => {
            const wallet = walletById.get(r.wallet_id ?? '');
            const walletArchived = !!wallet && wallet.archived_at !== null;
            const next = r.paused || walletArchived || r.salary_id
              ? null
              : nextDueDate({ ...r, day_of_month: r.day_of_month ?? 1 }, today);
            const ended = !r.salary_id && !r.paused && !walletArchived && next === null;
            return (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-3" data-testid="recurring-item">
                <div className="min-w-0 space-y-0.5">
                  <p className="font-semibold text-foreground break-words">{title(r)}</p>
                  <p className="text-xs text-muted-foreground">
                    {r.salary_id
                      ? 'Recorded automatically on its pay day'
                      : `${TYPE_TONE[r.type].sign}${formatCurrency(r.amount ?? 0, r.currency ?? 'USD')} every month on day ${r.day_of_month}${wallet ? ` · ${wallet.name}` : ''}`}
                    {next && ` · next ${formatDateOnly(next)}`}
                    {r.end_date && ` · until ${formatDateOnly(r.end_date)}`}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {(r.paused || walletArchived) && (
                    <Badge variant="outline" data-testid="recurring-status">{walletArchived ? 'Paused: wallet archived' : 'Paused'}</Badge>
                  )}
                  {ended && <Badge variant="outline" data-testid="recurring-status">Ended</Badge>}
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busy === r.id}
                    onClick={() => togglePause(r)}
                    aria-label={`${r.paused ? 'Resume' : 'Pause'} ${title(r)}`}
                  >
                    {r.paused ? <Play className="h-4 w-4 mr-1" aria-hidden="true" /> : <Pause className="h-4 w-4 mr-1" aria-hidden="true" />}
                    {r.paused ? 'Resume' : 'Pause'}
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => setToDelete(r)}
                    aria-label={`Delete ${title(r)}`}
                    title="Delete"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      </CardContent>

      <DeleteConfirmModal
        isOpen={toDelete !== null}
        onClose={() => setToDelete(null)}
        onConfirm={confirmDelete}
        title="Delete Repeating Transaction"
        description="Stop repeating it? The transactions it already added stay."
        itemName={toDelete ? title(toDelete) : undefined}
      />
    </Card>
  );
}
