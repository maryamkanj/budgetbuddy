import { useMemo } from 'react';
import { convertMoney, roundMoney, Currency } from '@/lib/utils/money';
import { bucketSeries, spendingByCategory, summarizeTotals } from '@/lib/utils/aggregates';
import { shortDateLabel } from '@/lib/utils/date';
import { useExchangeRate } from '@/hooks/useExchangeRate';
import { useSupabaseAuth } from '@/providers/SupabaseAuthProvider';
import type { DashboardStats } from '@/lib/actions/dashboard';
import { Database } from '@/types/database';
import { getGoalEffectiveStatus } from '@/lib/utils/goals';
import { useToday } from '@/hooks/useToday';

type Salary = Database['public']['Tables']['salaries']['Row'];
type Goal = Database['public']['Tables']['goals']['Row'];

const EMPTY_STATS: DashboardStats = { monthRows: [], weekRows: [], weekStarts: [] };

/**
 * Dashboard numbers from server-side aggregates (all of this month's rows,
 * not just the recent list), converted to the profile currency.
 */
export function useFinancialSummary(stats: DashboardStats | undefined, salaries: Salary[], goals: Goal[]) {
  const rate = useExchangeRate();
  const today = useToday();
  const { userProfile } = useSupabaseAuth();
  const salary = useMemo(() => (salaries.length > 0 ? salaries[0] : null), [salaries]);
  const { monthRows, weekRows, weekStarts } = stats ?? EMPTY_STATS;

  // Totals are shown in the profile currency (fallback: salary currency, then USD).
  const currency: Currency = userProfile?.currency || salary?.currency || 'USD';

  const summary = useMemo(() => {
    const totals = summarizeTotals(monthRows, currency, rate);
    return {
      ...totals,
      spendingByCategory: spendingByCategory(monthRows, currency, rate),
      weeklyTrends: bucketSeries(weekRows, weekStarts, currency, rate).map(b => ({
        week: shortDateLabel(b.bucket),
        spending: b.spending,
        saving: b.saving,
      })),
    };
  }, [monthRows, weekRows, weekStarts, currency, rate]);

  // Salary expressed in the display currency, for budget comparisons.
  const salaryInDisplayCurrency = useMemo(
    () => (salary ? convertMoney(salary.base_salary, salary.currency, currency, rate) : 0),
    [salary, currency, rate]
  );

  const activeGoalsCount = useMemo(() =>
    goals.filter(g => getGoalEffectiveStatus(g, today) === 'Active').length,
    [goals, today]
  );

  // Average size of this month's transactions (spending and saving).
  const avgTransactionAmount = useMemo(() => {
    if (summary.count === 0) return 0;
    return roundMoney((summary.totalSpending + summary.totalSaving) / summary.count, currency);
  }, [summary, currency]);

  return useMemo(
    () => ({
      summary,
      salary,
      salaryInDisplayCurrency,
      currency,
      activeGoalsCount,
      avgTransactionAmount,
    }),
    [summary, salary, salaryInDisplayCurrency, currency, activeGoalsCount, avgTransactionAmount]
  );
}
