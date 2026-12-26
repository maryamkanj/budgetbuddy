'use client';

import { Database } from '@/types/database';
import { formatDateOnly } from '@/lib/utils/date';

import { useState, useOptimistic, useTransition } from 'react';
import { useFinancialSummary } from '@/hooks/useFinancialSummary';
import { SummaryCards } from '@/components/features/dashboard/SummaryCards';
import { CategoryChart } from '@/components/features/dashboard/CategoryChart';
import { TrendsChart } from '@/components/features/dashboard/TrendsChart';
import { GoalsProgress } from '@/components/features/dashboard/GoalsProgress';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { TrendingUp, PiggyBank, CreditCard, Edit, Trash2, PieChart, Receipt, Plus } from 'lucide-react';
import { formatCurrency } from '@/lib/utils/financial';
import { sumMoney } from '@/lib/utils/money';
import Link from 'next/link';
import { TierBadge } from '@/components/features/saas/BadgeTier';
import { TransactionUsageMeter, GoalUsageMeter, SalaryUsageMeter } from '@/components/features/saas/UsageMeter';
import { useSubscription, useUsageLimits } from '@/providers/SubscriptionProvider';
import { useCategories } from '@/providers/CategoryProvider';
import { categoryLabel } from '@/lib/utils/category';
import { DeleteConfirmModal } from '@/components/common/DeleteConfirmModal';
import { EmptyState } from '@/components/common/EmptyState';
import { OnboardingChecklist } from '@/components/features/dashboard/OnboardingChecklist';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { deleteTransactionAction } from '@/lib/actions/transactions';
import type { DashboardStats } from '@/lib/actions/dashboard';

interface DashboardClientProps {
  initialTransactions?: Database['public']['Tables']['transactions']['Row'][];
  initialGoals?: Database['public']['Tables']['goals']['Row'][];
  initialSalaries?: Database['public']['Tables']['salaries']['Row'][];
  stats?: DashboardStats;
}

export function DashboardClient({
  initialTransactions = [],
  initialGoals = [],
  initialSalaries = [],
  stats
}: DashboardClientProps) {
  const { categoryNames } = useCategories();

  const { tier, trackUsage } = useSubscription();
  const usageLimits = useUsageLimits();

  // Server data comes in as props; deleteTransactionAction calls revalidatePath,
  // so the page re-renders with fresh props (list, totals, charts) in the same request.
  const [transactions, removeOptimistic] = useOptimistic(
    initialTransactions,
    (current, id: string) => current.filter(t => t.id !== id)
  );
  const [, startTransition] = useTransition();
  const goals = initialGoals;
  const salaries = initialSalaries;

  const [transactionToDelete, setTransactionToDelete] = useState<string | null>(null);
  const [showDeleteModal, setShowDeleteModal] = useState(false);

  const { summary, salary, salaryInDisplayCurrency, currency, activeGoalsCount, avgTransactionAmount } = useFinancialSummary(stats, salaries, goals);

  const spentRatio = salaryInDisplayCurrency > 0 ? summary.totalSpending / salaryInDisplayCurrency : 0;

  const handleDeleteClick = (id: string) => {
    setTransactionToDelete(id);
    setShowDeleteModal(true);
  };

  const confirmDelete = () => {
    const id = transactionToDelete;
    if (!id) return;
    setShowDeleteModal(false);
    setTransactionToDelete(null);
    startTransition(async () => {
      removeOptimistic(id);
      const result = await deleteTransactionAction(id);
      if (!result.success) {
        toast.error(result.error || 'Failed to delete transaction. Please try again.');
        return;
      }
      trackUsage('transactions', -1);
      toast.success('Transaction deleted');
    });
  };

  return (
    <div className="space-y-8">
      <OnboardingChecklist
        hasSalary={salaries.length > 0}
        hasTransaction={transactions.length > 0}
        hasGoal={goals.length > 0}
      />

      <SummaryCards
        totalSpending={summary.totalSpending}
        totalSaving={summary.totalSaving}
        netAmount={summary.netAmount}
        currency={currency}
        activeGoals={activeGoalsCount}
      />

      <div className="grid grid-cols-1 @4xl:grid-cols-3 gap-8">
        <div className="@4xl:col-span-2 space-y-8">
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,18rem),1fr))] gap-6">
            <div className="space-y-4">
              <h2 className="text-sm font-medium text-muted-foreground">Spending by Category</h2>
              <CategoryChart data={summary.spendingByCategory} currency={currency} />
            </div>
            <div className="space-y-4">
              <h2 className="text-sm font-medium text-muted-foreground">Financial Trends</h2>
              <TrendsChart data={summary.weeklyTrends} currency={currency} />
            </div>
          </div>

          <Card className="border-border shadow-sm">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-lg font-bold flex items-center gap-2">
                <PieChart className="h-5 w-5 text-primary-text" />
                Recent Transactions
              </CardTitle>
              <Link href="/transactions" className="inline-flex items-center min-h-11 md:min-h-0 text-sm text-primary-text hover:underline font-medium">
                View All
              </Link>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                {transactions.slice(0, 5).map((transaction) => (
                  <div
                    key={transaction.id}
                    className="group flex items-center justify-between p-3 rounded-2xl hover:bg-foreground/5 transition-all duration-300 border border-transparent hover:border-foreground/5 hover:translate-x-1"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-4">
                      <div className={`p-2 rounded-full transition-colors ${transaction.type === 'Saving' ? 'bg-brand-success/10 text-brand-success' : 'bg-muted text-muted-foreground group-hover:bg-destructive/10 group-hover:text-destructive'}`} />
                      <div className="min-w-0 flex-1">
                        <p className="font-medium text-sm truncate">
                          {categoryLabel(transaction, categoryNames)}
                        </p>
                        <p className="text-xs text-muted-foreground truncate">
                          {transaction.note || categoryLabel(transaction, categoryNames)} • {formatDateOnly(transaction.date)}
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1 pl-2 sm:flex-row sm:items-center sm:gap-3">
                      <div className="text-right">
                        <p className={`font-mono font-bold text-sm ${transaction.type === 'Saving' ? 'text-brand-success' : 'text-foreground'}`}>
                          {transaction.type === 'Saving' ? '+' : '-'}
                          {formatCurrency(transaction.amount, transaction.currency)}
                        </p>
                      </div>
                      <div className="flex gap-1 md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100 transition-opacity">
                        {transaction.id.startsWith('temp-') ? (
                          <Button variant="ghost" size="icon" className="md:h-7 md:w-7" aria-label="Edit transaction" disabled>
                            <Edit className="h-3.5 w-3.5" />
                          </Button>
                        ) : (
                          <Button asChild variant="ghost" size="icon" className="md:h-7 md:w-7">
                            <Link href={`/transactions?edit=${transaction.id}`} aria-label="Edit transaction">
                              <Edit className="h-3.5 w-3.5" />
                            </Link>
                          </Button>
                        )}
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label="Delete transaction"
                          className="md:h-7 md:w-7 text-muted-foreground hover:text-foreground hover:bg-muted"
                          onClick={() => handleDeleteClick(transaction.id)}
                          disabled={transaction.id.startsWith('temp-')}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  </div>
                ))}

                {transactions.length === 0 && (
                  <EmptyState
                    className="py-8"
                    icon={Receipt}
                    title="No transactions yet"
                    description="Log your first spending or saving to see it here."
                    action={
                      <Button asChild className="font-bold px-6 rounded-xl">
                        <Link href="/transactions">
                          <Plus className="h-4 w-4 mr-2" />
                          Add your first transaction
                        </Link>
                      </Button>
                    }
                  />
                )}
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-8">
          <GoalsProgress goals={goals} />

          <Card className="border-border shadow-sm">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <TrendingUp className="h-5 w-5 text-primary-text" />
                Financial Metrics
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                <div className="flex flex-wrap justify-between items-center gap-x-3">
                  <span className="text-sm text-muted-foreground">Transactions this month</span>
                  <span className="font-bold">{summary.count}</span>
                </div>
                <div className="flex flex-wrap justify-between items-center gap-x-3">
                  <span className="text-sm text-muted-foreground">Active Goals</span>
                  <span className="font-bold">{activeGoalsCount}</span>
                </div>
                <div className="flex flex-wrap justify-between items-center gap-x-3">
                  <span className="text-sm text-muted-foreground">Avg. Transaction (month)</span>
                  <span className="font-mono font-bold">
                    {formatCurrency(avgTransactionAmount, currency)}
                  </span>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="border-border shadow-sm">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <PiggyBank className="h-5 w-5 text-primary-text" />
                Budget Overview
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                <div>
                  <div className="flex flex-wrap justify-between items-center gap-x-3 mb-2">
                    <span className="text-sm text-muted-foreground">Monthly Budget</span>
                    <span className="font-mono font-bold text-foreground">
                      {salary ? formatCurrency(salaryInDisplayCurrency, currency) : 'Not Set'}
                    </span>
                  </div>
                  {salary && (
                    <p className="-mt-1 mb-2 text-right text-xs text-muted-foreground break-words">
                      From {salary.salary_name || 'Salary'}{salary.company_name ? ` • ${salary.company_name}` : ''}
                    </p>
                  )}
                  <div className="flex flex-wrap justify-between items-center gap-x-3 mb-2">
                    <span className="text-sm text-muted-foreground">Spent this month</span>
                    <span className="font-mono font-bold text-foreground">
                      {formatCurrency(summary.totalSpending, currency)}
                    </span>
                  </div>
                  <div className="flex flex-wrap justify-between items-center gap-x-3">
                    <span className="text-sm text-muted-foreground">Remaining</span>
                    <span className="font-mono font-bold text-primary-text">
                      {salary ? formatCurrency(sumMoney([salaryInDisplayCurrency, -summary.totalSpending]), currency) : 'N/A'}
                    </span>
                  </div>
                </div>
                {salary && (
                  <div className="w-full bg-muted rounded-full h-2 relative overflow-hidden">
                    <div
                      className={cn(
                        "h-full rounded-full transition-all duration-700 ease-in-out",
                        spentRatio > 0.9 ? "bg-destructive shadow-glow-danger" :
                        spentRatio > 0.7 ? "bg-warning shadow-glow-warning" :
                        "bg-primary shadow-glow-primary"
                      )}
                      style={{ width: `${Math.min(spentRatio * 100, 100)}%` }}
                    />
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          <Card className="border-border shadow-sm">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <PiggyBank className="h-5 w-5 text-primary-text" />
                Salary Management
              </CardTitle>
            </CardHeader>
            <CardContent>
              {salary ? (
                <div className="space-y-4">
                  <div className="flex flex-wrap justify-between items-center gap-x-3">
                    <span className="text-sm font-medium text-foreground">Monthly Salary</span>
                    <span className="font-mono text-lg font-bold text-foreground">
                      {formatCurrency(salary.base_salary, salary.currency)}
                    </span>
                  </div>
                  <Button asChild variant="outline" className="w-full h-11 rounded-xl border-border hover:bg-foreground/5 font-semibold text-xs uppercase tracking-widest transition-all">
                    <Link href="/salaries">
                      Manage Salary
                    </Link>
                  </Button>
                </div>
              ) : (
                <div className="text-center space-y-3">
                  <p className="text-muted-foreground text-sm">
                    Set up your salary to start budget planning
                  </p>
                  <Button asChild className="w-full bg-gradient-to-br from-primary via-primary/95 to-primary/90 text-white shadow-lg shadow-primary/20 rounded-xl px-8 h-11 font-bold text-sm tracking-tight transition-all hover:translate-y-[-1px] active:translate-y-[0px] hover:shadow-xl hover:shadow-primary/30 flex items-center justify-center gap-2 group">
                    <Link href="/salaries">
                      Set Salary
                    </Link>
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="border-border shadow-sm">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-semibold flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <CreditCard className="h-4 w-4 text-primary-text" />
                  Plan Usage
                </div>
                <TierBadge tier={tier} />
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 pt-4">
              <TransactionUsageMeter current={usageLimits.transactions.current} />
              <GoalUsageMeter current={usageLimits.goals.current} />
              <SalaryUsageMeter current={usageLimits.salaries.current} />
            </CardContent>
          </Card>
        </div>
      </div>

      <DeleteConfirmModal
        isOpen={showDeleteModal}
        onClose={() => {
          setShowDeleteModal(false);
          setTransactionToDelete(null);
        }}
        onConfirm={confirmDelete}
        title="Delete Transaction"
        description="Are you sure you want to delete this transaction? This action cannot be undone."
      />
    </div>
  );
}
