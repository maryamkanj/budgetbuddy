'use client';

import { useMemo, useState } from 'react';
import { formatDateOnly } from '@/lib/utils/date';
import { PeriodSwitch } from '@/components/common/PeriodSwitch';
import { convertToUSD, formatCurrency } from '@/lib/utils/financial';
import { Currency } from '@/lib/utils/money';
import { summarizeTotals } from '@/lib/utils/aggregates';
import { useExchangeRate } from '@/hooks/useExchangeRate';
import { useSupabaseAuth } from '@/providers/SupabaseAuthProvider';
import { useCategories } from '@/providers/CategoryProvider';
import { categoryLabel } from '@/lib/utils/category';
import type { TransactionsOverview } from '@/lib/actions/transactionFetchActions';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { FinancialNumber } from '@/components/common/FinancialNumber';
import { StatCard } from '@/components/common/StatCard';
import { Search, Filter, TrendingDown, TrendingUp, DollarSign, Database as DatabaseIcon, Calendar, Edit, Trash2, Plus, Wallet } from 'lucide-react';
import { useTransactionsPage } from '@/components/features/transactions/TransactionsClient';
import { Database } from '@/types/database';

type Transaction = Database['public']['Tables']['transactions']['Row'];

export function TransactionsList({
  overview = null
}: {
  /** Server-side month totals and exact count (null if the fetch failed). */
  overview?: TransactionsOverview | null
}) {
  const {
    transactions,
    wallets,
    fetchMore: fetchMoreTransactions,
    hasMore: hasMoreTransactions,
    isFetchingMore,
    openAddModal,
    openEditModal,
    openDeleteModal
  } = useTransactionsPage();
  const rate = useExchangeRate();
  const { userProfile } = useSupabaseAuth();
  const { categoryNames } = useCategories();
  const currency: Currency = userProfile?.currency || 'USD';

  const [filter, setFilter] = useState<'all' | Transaction['type']>('all');
  const periodLabel = overview?.periodLabel || 'THIS MONTH';
  const walletNames = useMemo(() => new Map(wallets.map(w => [w.id, w.name])), [wallets]);
  const walletLabel = (t: Transaction) => {
    const from = walletNames.get(t.wallet_id) ?? 'Wallet';
    return t.type === 'Saving' && t.to_wallet_id ? `${from} → ${walletNames.get(t.to_wallet_id) ?? 'Wallet'}` : from;
  };
  const [searchTerm, setSearchTerm] = useState('');

  const filteredTransactions = useMemo(() => {
    return transactions.filter(transaction => {
      const matchesFilter = filter === 'all' || transaction.type === filter;
      const matchesSearch = searchTerm === '' ||
        transaction.note?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        categoryLabel(transaction, categoryNames).toLowerCase().includes(searchTerm.toLowerCase());
      return matchesFilter && matchesSearch;
    });
  }, [transactions, filter, searchTerm, categoryNames]);

  const groupedTransactions = useMemo(() => {
    const groups: { [key: string]: Transaction[] } = {};
    filteredTransactions.forEach(t => {
      if (!groups[t.date]) groups[t.date] = [];
      groups[t.date].push(t);
    });
    return Object.entries(groups).sort((a, b) => b[0].localeCompare(a[0]));
  }, [filteredTransactions]);

  // The period's totals over ALL rows (server aggregates), not just loaded pages. Net = income - spending.
  const stats = useMemo(() => {
    const t = summarizeTotals(overview?.periodRows ?? [], currency, rate);
    return { spending: t.totalSpending, saving: t.totalSaving, net: t.netAmount };
  }, [overview, currency, rate]);

  return (
    <div className="space-y-8">
      <PeriodSwitch value={overview?.period ?? 'month'} />
      <div className="grid grid-cols-1 @lg:grid-cols-2 @4xl:grid-cols-4 gap-4 sm:gap-6">
        <StatCard
          title="Total Spending"
          value={<FinancialNumber amount={-Math.abs(stats.spending)} currency={currency} showSign={false} />}
          icon={TrendingDown}
          iconColor="text-destructive"
          iconBgColor="bg-destructive/10"
          description={periodLabel}
        />

        <StatCard
          title="Total Savings"
          value={<FinancialNumber amount={stats.saving} currency={currency} />}
          icon={TrendingUp}
          iconColor="text-primary-text"
          iconBgColor="bg-primary/10"
          description={periodLabel}
        />

        <StatCard
          title="Net Position"
          value={<FinancialNumber amount={stats.net} currency={currency} />}
          icon={DollarSign}
          iconColor="text-accent"
          iconBgColor="bg-accent/10"
          trend={{
            value: stats.net >= 0 ? 'LEFT' : 'OVERSPENT',
            isPositive: stats.net >= 0,
            label: 'INCOME − SPENDING'
          }}
        />

        <StatCard
          title="Total Activity"
          value={overview?.totalCount ?? transactions.length}
          icon={DatabaseIcon}
          iconColor="text-accent"
          iconBgColor="bg-accent/10"
          description="All logged entries"
        />
      </div>


      <div className="flex flex-col md:flex-row gap-4 bg-card/40 p-3 sm:p-4 rounded-xl border border-border backdrop-blur-xl shadow-sm">
        <div className="relative flex-1 group">
          <Search className="absolute left-6 top-1/2 transform -translate-y-1/2 h-5 w-5 text-muted-foreground group-focus-within:text-primary-text transition-colors" />
          <Input
            placeholder="Search note, category..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="pl-14 sm:pl-16 bg-transparent border-none text-base sm:text-lg h-12 sm:h-14 focus-visible:ring-0 focus-visible:ring-offset-0 placeholder:text-muted-foreground font-medium"
          />
        </div>
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="w-full sm:w-64">
            <Select value={filter} onValueChange={(value: 'all' | Transaction['type']) => setFilter(value)}>
              <SelectTrigger className="bg-foreground/5 border-border rounded-xl focus:ring-1 focus:ring-primary/20 backdrop-blur-md transition-all hover:bg-foreground/10 px-6 font-semibold">
                <div className="flex items-center gap-3">
                  <Filter className="h-4 w-4 text-primary-text" />
                  <SelectValue placeholder="All types" />
                </div>
              </SelectTrigger>
              <SelectContent className="bg-brand-dark border-border text-foreground rounded-xl shadow-2xl p-2">
                <SelectItem value="all" className="rounded-lg py-3 cursor-pointer">All History</SelectItem>
                <SelectItem value="Spending" className="rounded-lg py-3 cursor-pointer">Spending Only</SelectItem>
                <SelectItem value="Income" className="rounded-lg py-3 cursor-pointer">Income Only</SelectItem>
                <SelectItem value="Saving" className="rounded-lg py-3 cursor-pointer">Savings Only</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>

      <div className="space-y-8 pb-20">
        {transactions.length === 0 ? (
          <Card className="bg-card/20 border-2 border-dashed border-border p-12 sm:p-24 text-center rounded-xl backdrop-blur-sm">
            <div className="flex flex-col items-center gap-6">
              <div className="p-8 bg-foreground/5 rounded-2xl ring-1 ring-border shadow-xl">
                <Calendar className="h-12 w-12 text-muted-foreground opacity-40" />
              </div>
              <div className="space-y-2">
                <h2 className="text-2xl font-bold text-foreground tracking-tight">No transactions yet</h2>
                <p className="text-muted-foreground text-base max-w-sm mx-auto font-medium">
                  Add your first transaction to start tracking your spending and savings.
                </p>
              </div>
              <Button onClick={openAddModal} className="font-bold px-8 rounded-xl">
                <Plus className="h-4 w-4 mr-2" />
                Add your first transaction
              </Button>
            </div>
          </Card>
        ) : groupedTransactions.length === 0 ? (
          <Card className="bg-card/20 border-2 border-dashed border-border p-12 sm:p-24 text-center rounded-xl backdrop-blur-sm group">
            <div className="flex flex-col items-center gap-6">
              <div className="p-8 bg-foreground/5 rounded-2xl ring-1 ring-border group-hover:scale-110 transition-transform duration-500 shadow-xl">
                <Calendar className="h-12 w-12 text-muted-foreground opacity-20" />
              </div>
              <div className="space-y-2">
                <h2 className="text-2xl font-bold text-foreground tracking-tight">No transactions found</h2>
                <p className="text-muted-foreground text-base max-w-sm mx-auto font-medium opacity-60">
                  We couldn&apos;t find any transactions matching your current filters.
                </p>
              </div>
              <Button
                variant="ghost"
                className="text-primary-text hover:bg-primary/10 font-bold px-8 py-6 rounded-xl text-lg transition-all"
                onClick={() => { setFilter('all'); setSearchTerm(''); }}
              >
                Reset all filters
              </Button>
            </div>
          </Card>
        ) : (
          groupedTransactions.map(([date, dateTransactions]) => (
            <div key={date} className="space-y-8">
              <div className="flex items-center gap-2 sm:gap-8 sticky top-12 z-20 py-4 pointer-events-none">
                <div className="h-0.5 flex-1 bg-gradient-to-r from-transparent via-white/10 to-transparent"></div>
                <Badge variant="outline" className="bg-brand-dark/80 border-foreground/10 py-2 px-4 sm:py-3 sm:px-8 text-muted-foreground font-mono text-2xs sm:text-sm uppercase tracking-[0.1em] sm:tracking-[0.2em] shadow-2xl backdrop-blur-2xl pointer-events-auto rounded-full ring-1 ring-foreground/5 whitespace-nowrap">
                  {formatDateOnly(date, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}
                </Badge>
                <div className="h-0.5 flex-1 bg-gradient-to-r from-transparent via-white/10 to-transparent"></div>
              </div>

              <div className="grid grid-cols-1 gap-4">
                {dateTransactions.map((transaction) => (
                  <Card
                    key={transaction.id}
                    className="group flex flex-row flex-wrap items-center justify-between p-4 sm:p-6 border-border shadow-sm hover:shadow-md transition-all duration-300 gap-4 md:gap-6"
                  >
                    <div className="flex items-center gap-4 sm:gap-6 flex-1 min-w-0 basis-64">
                      <div className={`h-12 w-12 sm:h-14 sm:w-14 rounded-xl flex items-center justify-center flex-shrink-0 transition-all duration-300 group-hover:scale-110 shadow-sm ${transaction.type === 'Spending'
                        ? 'bg-destructive/10 text-destructive'
                        : 'bg-brand-success/10 text-brand-success'
                        }`}>
                        {transaction.type === 'Spending' ? <TrendingDown className="h-6 w-6 sm:h-7 sm:w-7" /> : <TrendingUp className="h-6 w-6 sm:h-7 sm:w-7" />}
                      </div>
                      <div className="min-w-0 flex-1 space-y-1">
                        <p className="font-bold text-lg sm:text-xl text-foreground truncate tracking-tight">
                          {categoryLabel(transaction, categoryNames)}
                        </p>
                        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground font-medium">
                          <Badge variant="outline" className={`h-5 text-2xs uppercase tracking-widest px-2 font-bold whitespace-nowrap ${transaction.type === 'Spending' ? 'bg-destructive/10 text-destructive border-none' : 'bg-brand-success/10 text-brand-success border-none'
                            }`}>
                            {transaction.type}
                          </Badge>
                          <span className="inline-flex min-w-0 items-center gap-1 truncate" data-testid="transaction-wallet">
                            <Wallet className="h-3 w-3 shrink-0" aria-hidden="true" />
                            <span className="sr-only">Wallet: </span>
                            <span className="truncate">{walletLabel(transaction)}</span>
                          </span>
                          {transaction.note && (
                            <span className="truncate opacity-70 italic">
                              &quot;{transaction.note}&quot;
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="ml-auto flex flex-row flex-wrap items-center justify-end gap-x-4 gap-y-2">
                      <div className="text-right min-w-0">
                        <p className={`font-mono font-bold text-lg sm:text-2xl tracking-tighter ${transaction.type === 'Spending' ? 'text-foreground' : 'text-brand-success'
                          }`}>
                          {transaction.type === 'Spending' ? '-' : '+'}{formatCurrency(transaction.amount, transaction.currency as 'USD' | 'LBP')}
                        </p>
                        {transaction.type === 'Saving' && transaction.exchange_rate != null && transaction.to_amount != null && (
                          <p className="text-xs text-muted-foreground font-mono mt-0.5" data-testid="transfer-received">
                            → {formatCurrency(transaction.to_amount, transaction.currency === 'USD' ? 'LBP' : 'USD')} received
                          </p>
                        )}
                        {transaction.currency === 'LBP' && (
                          <p className="text-2xs text-muted-foreground font-mono opacity-60 uppercase tracking-widest mt-0.5">
                            ≈ {formatCurrency(convertToUSD(transaction.amount, 'LBP', rate), 'USD')}
                          </p>
                        )}
                      </div>

                      <div className="flex gap-2">
                        <button
                          onClick={() => openEditModal(transaction)}
                          aria-label="Edit transaction"
                          disabled={transaction.id.startsWith('temp-')}
                          className="size-11 sm:size-12 flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-secondary rounded-xl transition-all"
                        >
                          <Edit className="h-5 w-5" />
                        </button>
                        <button
                          onClick={() => openDeleteModal(transaction.id)}
                          aria-label="Delete transaction"
                          disabled={transaction.id.startsWith('temp-')}
                          className="size-11 sm:size-12 flex items-center justify-center text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded-xl transition-all"
                        >
                          <Trash2 className="h-5 w-5" />
                        </button>
                      </div>
                    </div>
                  </Card>
                ))}
              </div>
            </div>
          ))
        )}

        {hasMoreTransactions && (
          <div className="flex justify-center pt-16">
            <Button
              variant="outline"
              onClick={fetchMoreTransactions}
              disabled={isFetchingMore}
              className="w-full sm:w-auto px-8 sm:px-16 py-5 sm:py-8 border-foreground/10 hover:bg-foreground/5 rounded-2xl sm:rounded-3xl text-sm sm:text-xl text-muted-foreground hover:text-white font-bold hover:border-foreground/20 transition-all shadow-2xl backdrop-blur-md"
            >
              {isFetchingMore ? 'Loading...' : 'Load older transactions'}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
