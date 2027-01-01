import type { TransactionType } from '@/lib/utils/transactionFilters';

/**
 * How each transaction type looks in lists: spending '-', income green '+',
 * a transfer (stored as Saving) neutral with no sign, since the money only
 * moves between the user's own wallets.
 */
export const TYPE_TONE: Record<TransactionType, { icon: string; badge: string; amount: string; sign: string }> = {
  Spending: { icon: 'bg-destructive/10 text-destructive', badge: 'bg-destructive/10 text-destructive', amount: 'text-foreground', sign: '-' },
  Income: { icon: 'bg-brand-success/10 text-brand-success', badge: 'bg-brand-success/10 text-brand-success', amount: 'text-brand-success', sign: '+' },
  Saving: { icon: 'bg-muted text-muted-foreground', badge: 'bg-muted text-muted-foreground', amount: 'text-muted-foreground', sign: '' },
};
