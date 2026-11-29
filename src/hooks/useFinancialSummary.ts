import { useMemo } from 'react';
import { calculateFinancialSummary } from '@/lib/utils/financial';
import { sumMoney, toNumber, convertMoney, roundMoney, Currency } from '@/lib/utils/money';
import { useExchangeRate } from '@/hooks/useExchangeRate';
import { useSupabaseAuth } from '@/providers/SupabaseAuthProvider';
import { Database } from '@/types/database';

type Transaction = Database['public']['Tables']['transactions']['Row'];
type Salary = Database['public']['Tables']['salaries']['Row'];
type Goal = Database['public']['Tables']['goals']['Row'];

export function useFinancialSummary(transactions: Transaction[], salaries: Salary[], goals: Goal[]) {
  const rate = useExchangeRate();
  const { userProfile } = useSupabaseAuth();
  const salary = useMemo(() => (salaries.length > 0 ? salaries[0] : null), [salaries]);

  // Totals are shown in the profile currency (fallback: salary currency, then USD).
  const currency: Currency = userProfile?.currency || salary?.currency || 'USD';

  const summary = useMemo(
    () => calculateFinancialSummary(transactions, currency, rate),
    [transactions, currency, rate]
  );

  // Salary expressed in the display currency, for budget comparisons.
  const salaryInDisplayCurrency = useMemo(
    () => (salary ? convertMoney(salary.base_salary, salary.currency, currency, rate) : 0),
    [salary, currency, rate]
  );

  const activeGoalsCount = useMemo(() => 
    goals.filter(g => g.status === 'Active' && g.current_amount < g.target_amount).length, 
    [goals]
  );

  const avgTransactionAmount = useMemo(() => {
    if (transactions.length === 0) return 0;
    const total = sumMoney(transactions.map(t => convertMoney(toNumber(t.amount), t.currency, currency, rate)));
    return roundMoney(total / transactions.length, currency);
  }, [transactions, currency, rate]);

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
