import { useMemo } from 'react';
import { convertMoney, sumMoney, Currency } from '@/lib/utils/money';
import { avgDailySpending, bucketSeries, elapsedDays, spendingByCategory, summarizeTotals } from '@/lib/utils/aggregates';
import { shortDateLabel } from '@/lib/utils/date';
import { useExchangeRate } from '@/hooks/useExchangeRate';
import { useSupabaseAuth } from '@/providers/SupabaseAuthProvider';
import type { DashboardStats } from '@/lib/actions/dashboard';
import { Database } from '@/types/database';
import { getGoalEffectiveStatus } from '@/lib/utils/goals';
import { useToday } from '@/hooks/useToday';

type Salary = Database['public']['Tables']['salaries']['Row'];
type Goal = Database['public']['Tables']['goals']['Row'];

const EMPTY_STATS: DashboardStats = {
  periodRows: [], period: 'month', periodLabel: '', periodFrom: null, periodTo: null, weekRows: [], weekStarts: [],
};

/**
 * Dashboard numbers from server-side aggregates (every row of the period,
 * not just the recent list), converted to the profile currency.
 */
export function useFinancialSummary(stats: DashboardStats | undefined, salaries: Salary[], goals: Goal[]) {
  const rate = useExchangeRate();
  const today = useToday();
  const { userProfile } = useSupabaseAuth();
  const { periodRows, periodFrom, periodTo, weekRows, weekStarts } = stats ?? EMPTY_STATS;

  // Totals are shown in the profile currency (fallback: first salary's currency, then USD).
  const currency: Currency = userProfile?.currency || salaries[0]?.currency || 'USD';

  const summary = useMemo(() => {
    const totals = summarizeTotals(periodRows, currency, rate);
    return {
      ...totals,
      spendingByCategory: spendingByCategory(periodRows, currency, rate),
      weeklyTrends: bucketSeries(weekRows, weekStarts, currency, rate).map(b => ({
        week: shortDateLabel(b.bucket),
        spending: b.spending,
        saving: b.saving,
      })),
    };
  }, [periodRows, weekRows, weekStarts, currency, rate]);

  // The usual monthly amount of every salary, each converted once to the profile currency
  const usualSalaryTotal = useMemo(
    () => sumMoney(salaries.map(s => convertMoney(s.base_salary, s.currency, currency, rate))),
    [salaries, currency, rate]
  );

  const activeGoalsCount = useMemo(() =>
    goals.filter(g => getGoalEffectiveStatus(g, today) === 'Active').length,
    [goals, today]
  );

  // Spending per day over the days of the period that have passed so far
  const avgDaily = useMemo(() => {
    if (!periodFrom || !periodTo) return 0;
    return avgDailySpending(summary.totalSpending, elapsedDays(periodFrom, periodTo, today), currency);
  }, [summary.totalSpending, periodFrom, periodTo, today, currency]);

  return useMemo(
    () => ({
      summary,
      usualSalaryTotal,
      currency,
      activeGoalsCount,
      avgDailySpending: avgDaily,
    }),
    [summary, usualSalaryTotal, currency, activeGoalsCount, avgDaily]
  );
}
