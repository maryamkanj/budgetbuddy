'use client';

import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import {
  Archive, ArchiveRestore, ArrowRightLeft, Banknote, Briefcase, Edit, PiggyBank, Plus, Trash2, TrendingUp, Wallet as WalletIcon, AlertTriangle,
  type LucideIcon,
} from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/common/EmptyState';
import { StatCard } from '@/components/common/StatCard';
import { DeleteConfirmModal } from '@/components/common/DeleteConfirmModal';
import { UsageMeter } from '@/components/features/saas/UsageMeter';
import { WalletFormModal, type WalletFormData } from '@/components/features/wallets/WalletFormModal';
import { TransactionFormModal, type TransactionInput } from '@/components/features/transactions/TransactionFormModal';
import { useCategories } from '@/providers/CategoryProvider';
import { createTransactionAction } from '@/lib/actions/transactions';
import { createRepeatingTransactionAction } from '@/lib/actions/recurring';
import { useRouter } from 'next/navigation';
import { useSubscription } from '@/providers/SubscriptionProvider';
import { useSupabaseAuth } from '@/providers/SupabaseAuthProvider';
import { useExchangeRate } from '@/hooks/useExchangeRate';
import { formatCurrency } from '@/lib/utils/financial';
import type { Currency } from '@/lib/utils/money';
import {
  WALLET_KIND_LABEL, countedWallets, defaultWalletFor, totalInCurrency, type Wallet, type WalletWithBalance,
} from '@/lib/utils/wallets';
import {
  createWalletAction, deleteWalletAction, setWalletArchivedAction, updateWalletAction,
} from '@/lib/actions/wallets';
import { isUnlimited } from '@/lib/config/plans';
import { cn } from '@/lib/utils';

export const WALLET_KIND_ICON: Record<Wallet['kind'], LucideIcon> = {
  salary: Briefcase,
  cash: Banknote,
  savings: PiggyBank,
  investment: TrendingUp,
};

/**
 * Wallets page. The list comes from the server page as props; every action
 * calls revalidatePath, so balances and the list refresh without local copies.
 */
export function WalletsClient({ wallets }: { wallets: WalletWithBalance[] }) {
  const { plan, trackUsage } = useSubscription();
  const { userProfile } = useSupabaseAuth();
  const { categories, addCategory } = useCategories();
  const router = useRouter();
  const [transferOpen, setTransferOpen] = useState(false);
  const rate = useExchangeRate();
  const currency: Currency = userProfile?.currency || 'USD';

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Wallet | null>(null);
  const [toDelete, setToDelete] = useState<WalletWithBalance | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const active = useMemo(() => wallets.filter(w => w.archived_at === null), [wallets]);
  const archived = useMemo(() => wallets.filter(w => w.archived_at !== null), [wallets]);
  const total = useMemo(() => totalInCurrency(active, currency, rate), [active, currency, rate]);
  const used = countedWallets(wallets);
  const limit = plan.limits.wallets;
  const atLimit = !isUnlimited(limit) && used >= limit;

  const openAdd = () => {
    if (atLimit) {
      toast.error(`Your ${plan.name} plan allows ${limit} wallets. Archive one or upgrade to add more.`);
      return;
    }
    setEditing(null);
    setFormOpen(true);
  };

  // Transfer starts from the everyday wallet (salary, then cash) in the profile currency
  const transferFrom = defaultWalletFor(active, currency, 'spend') ?? active.find(w => w.kind !== 'savings' && w.kind !== 'investment') ?? active[0];

  const handleTransfer = async ({ repeat, ...data }: TransactionInput) => {
    const toastId = toast.loading('Moving money...');
    const result = repeat ? await createRepeatingTransactionAction(data, repeat.until) : await createTransactionAction(data);
    if (!result.success) {
      toast.error(result.error, { id: toastId });
      return;
    }
    trackUsage('transactions', 1);
    toast.success('Money moved', { id: toastId });
    setTransferOpen(false);
    router.refresh();
  };

  const openEdit = (w: Wallet) => {
    setEditing(w);
    setFormOpen(true);
  };

  const handleSubmit = async (data: WalletFormData) => {
    const result = editing
      ? await updateWalletAction(editing.id, { name: data.name, kind: data.kind, opening_balance: data.opening_balance })
      : await createWalletAction(data);
    if (!result.success) {
      toast.error(result.error);
      throw new Error(result.error);
    }
    toast.success(editing ? 'Wallet updated' : 'Wallet added');
    setFormOpen(false);
  };

  const setArchived = async (w: Wallet, value: boolean) => {
    setBusyId(w.id);
    const result = await setWalletArchivedAction(w.id, value);
    setBusyId(null);
    if (!result.success) return toast.error(result.error);
    toast.success(value ? `${w.name} archived` : `${w.name} is back in use`);
  };

  const confirmDelete = async () => {
    if (!toDelete) return;
    setBusyId(toDelete.id);
    const result = await deleteWalletAction(toDelete.id);
    setBusyId(null);
    setToDelete(null);
    if (!result.success) return toast.error(result.error);
    toast.success('Wallet deleted');
  };

  return (
    <div className="space-y-8">
      <PageHeader
        title="Wallets"
        description="Every pot of money you have, and what is left in each."
        icon={WalletIcon}
        action={
          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
            {active.length >= 2 && (
              <Button variant="outline" onClick={() => setTransferOpen(true)} className="w-full sm:w-auto rounded-xl px-6 h-12 font-bold">
                <ArrowRightLeft className="h-4 w-4 mr-2" />
                Transfer
              </Button>
            )}
            <Button onClick={openAdd} className="w-full sm:w-auto rounded-xl px-8 h-12 font-bold">
              <Plus className="h-4 w-4 mr-2" />
              Add Wallet
            </Button>
          </div>
        }
      />

      <div className="grid grid-cols-1 @2xl:grid-cols-2 gap-4 sm:gap-6">
        <StatCard
          title="Total balance"
          value={<span className={cn('font-mono', total < 0 && 'text-destructive')}>{formatCurrency(total, currency)}</span>}
          icon={WalletIcon}
          iconColor="text-primary-text"
          iconBgColor="bg-primary/10"
          description={`ALL WALLETS IN ${currency}`}
        />
        <UsageMeter
          title="Wallets"
          current={used}
          limit={limit}
          unit="wallets"
          showUpgradeButton
          icon={<WalletIcon className="h-4 w-4 text-primary-text" aria-hidden="true" />}
        />
      </div>

      {active.length === 0 ? (
        <EmptyState
          icon={WalletIcon}
          title="No wallets yet"
          description="Add a wallet for each pot of money: your salary account, cash, savings. Spending then comes out of a wallet."
          action={
            <Button onClick={openAdd} className="font-bold px-6 rounded-xl">
              <Plus className="h-4 w-4 mr-2" />
              Add your first wallet
            </Button>
          }
        />
      ) : (
        <ul className="grid grid-cols-1 @2xl:grid-cols-2 @5xl:grid-cols-3 gap-4 sm:gap-6" aria-label="Wallets in use">
          {active.map(w => (
            <li key={w.id}>
              <WalletCard
                wallet={w}
                busy={busyId === w.id}
                onEdit={() => openEdit(w)}
                onArchive={() => setArchived(w, true)}
                onDelete={() => setToDelete(w)}
              />
            </li>
          ))}
        </ul>
      )}

      {archived.length > 0 && (
        <section className="space-y-3" aria-labelledby="archived-wallets">
          <h2 id="archived-wallets" className="text-sm font-medium text-muted-foreground">Archived</h2>
          <ul className="space-y-2">
            {archived.map(w => (
              <li key={w.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card/40 px-4 py-3">
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{w.name}</span>
                  <span className="text-xs text-muted-foreground font-mono">{formatCurrency(w.balance, w.currency)}</span>
                </span>
                <span className="flex gap-2">
                  <Button variant="outline" size="sm" disabled={busyId === w.id} onClick={() => setArchived(w, false)}>
                    <ArchiveRestore className="h-4 w-4 mr-1.5" aria-hidden="true" />
                    Restore
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Delete ${w.name}`}
                    disabled={busyId === w.id}
                    onClick={() => setToDelete(w)}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <WalletFormModal
        isOpen={formOpen}
        onClose={() => setFormOpen(false)}
        onSubmit={handleSubmit}
        editingWallet={editing}
      />

      <TransactionFormModal
        isOpen={transferOpen}
        onClose={() => setTransferOpen(false)}
        onSubmit={handleTransfer}
        editingTransaction={null}
        categories={categories}
        addCategory={addCategory}
        wallets={wallets}
        preset={{ type: 'Saving', wallet_id: transferFrom?.id }}
      />

      <DeleteConfirmModal
        isOpen={toDelete !== null}
        onClose={() => setToDelete(null)}
        onConfirm={confirmDelete}
        isLoading={busyId !== null && busyId === toDelete?.id}
        title="Delete wallet"
        description="Only a wallet with no transactions can be deleted. To keep its history, archive it instead."
        itemName={toDelete?.name}
      />
    </div>
  );
}

function WalletCard({
  wallet,
  busy,
  onEdit,
  onArchive,
  onDelete,
}: {
  wallet: WalletWithBalance;
  busy: boolean;
  onEdit: () => void;
  onArchive: () => void;
  onDelete: () => void;
}) {
  const Icon = WALLET_KIND_ICON[wallet.kind];
  const negative = wallet.balance < 0;

  return (
    <Card className="h-full p-5 border-border shadow-sm flex flex-col gap-4" data-testid="wallet-card">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <div className="rounded-xl bg-primary/10 p-2.5 text-primary-text">
            <Icon className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h3 className="truncate font-bold text-foreground">{wallet.name}</h3>
            <p className="text-xs text-muted-foreground">{WALLET_KIND_LABEL[wallet.kind]}</p>
          </div>
        </div>
        <Badge variant="outline" className="shrink-0 font-mono text-2xs">{wallet.currency}</Badge>
      </div>

      <div>
        <p
          className={cn('font-mono text-2xl font-bold tracking-tight', negative ? 'text-destructive' : 'text-foreground')}
          data-testid="wallet-balance"
        >
          {formatCurrency(wallet.balance, wallet.currency)}
        </p>
        {negative ? (
          <p className="mt-1 flex items-center gap-1 text-xs font-medium text-destructive">
            <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
            Below zero
          </p>
        ) : (
          <p className="mt-1 text-xs text-muted-foreground">
            Started with {formatCurrency(wallet.opening_balance, wallet.currency)}
          </p>
        )}
      </div>

      <div className="mt-auto flex gap-1 border-t border-border pt-3">
        <Button variant="ghost" size="sm" onClick={onEdit} disabled={busy} aria-label={`Edit ${wallet.name}`}>
          <Edit className="h-4 w-4 mr-1.5" aria-hidden="true" />
          Edit
        </Button>
        <Button variant="ghost" size="sm" onClick={onArchive} disabled={busy} aria-label={`Archive ${wallet.name}`}>
          <Archive className="h-4 w-4 mr-1.5" aria-hidden="true" />
          Archive
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="ml-auto text-muted-foreground hover:text-destructive"
          onClick={onDelete}
          disabled={busy}
          aria-label={`Delete ${wallet.name}`}
        >
          <Trash2 className="h-4 w-4" />
        </Button>
      </div>
    </Card>
  );
}
