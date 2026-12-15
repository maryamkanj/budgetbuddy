import { Database } from '@/types/database';
import { categoryLabel } from '@/lib/utils/category';
import { getGoalEffectiveStatus } from '@/lib/utils/goals';
import { allocationAmount } from '@/lib/utils/allocations';
import {
  Currency,
  DEFAULT_EXCHANGE_RATE,
  convertMoney,
  roundMoney,
  safeRatioPct,
  sumMoney,
} from '@/lib/utils/money';

export { DEFAULT_EXCHANGE_RATE };

export const convertToUSD = (amount: number, currency: Currency, rate: number = DEFAULT_EXCHANGE_RATE): number =>
  convertMoney(amount, currency, 'USD', rate);

export const formatCurrency = (amount: number, currency: string = 'USD'): string => {
  return new Intl.NumberFormat(currency === 'LBP' ? 'en-LB' : 'en-US', {
    style: 'currency',
    currency: currency,
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount);
};

/** Short form for chart axes: $1.2K, LBP 1.5M. Full amounts stay in tooltips and tables. */
export const formatCurrencyCompact = (amount: number, currency: string = 'USD'): string => {
  return new Intl.NumberFormat(currency === 'LBP' ? 'en-LB' : 'en-US', {
    style: 'currency',
    currency: currency,
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(amount);
};

type Transaction = Database['public']['Tables']['transactions']['Row'];
type Goal = Database['public']['Tables']['goals']['Row'];
type Salary = Database['public']['Tables']['salaries']['Row'];
type SalaryAllocation = Database['public']['Tables']['salary_allocations']['Row'];

export interface FinancialSummary {
  totalSpending: number;
  totalSaving: number;
  netAmount: number;
  spendingByCategory: { category: string; amount: number; percentage: number }[];
  weeklyTrends: { week: string; spending: number; saving: number }[];
  averageDailySpending: number;
  biggestExpenseCategory: string;
  savingsRate: number;
}

export interface GoalProgress {
  active: number;
  completed: number;
  failed: number;
  totalSaved: number;
  totalTarget: number;
  overallProgress: number;
}

export interface SalaryAnalysis {
  totalSalary: number;
  totalAllocated: number;
  allocationPercentage: number;
  unallocatedAmount: number;
  allocationsByCategory: { category: string; amount: number; percentage: number }[];
}

/**
 * Totals are returned in `displayCurrency` (default USD): every transaction is
 * converted at `rate` (LBP per USD) before summing.
 */
export function calculateFinancialSummary(
  transactions: Transaction[],
  displayCurrency: Currency = 'USD',
  rate: number = DEFAULT_EXCHANGE_RATE
): FinancialSummary {
  const transactionsInUSD = transactions.map(tx => ({
    ...tx,
    amount: convertMoney(tx.amount || 0, (tx.currency as Currency) || 'USD', displayCurrency, rate)
  }));

  if (transactionsInUSD.length === 0) {
    return {
      totalSpending: 0,
      totalSaving: 0,
      netAmount: 0,
      spendingByCategory: [],
      weeklyTrends: [],
      averageDailySpending: 0,
      biggestExpenseCategory: '',
      savingsRate: 0
    };
  }

  const spendingTransactions = transactionsInUSD.filter(t => t.type === 'Spending');
  const savingTransactions = transactionsInUSD.filter(t => t.type === 'Saving');

  const totalSpending = sumMoney(spendingTransactions.map(t => t.amount));
  const totalSaving = sumMoney(savingTransactions.map(t => t.amount));
  const netAmount = sumMoney([totalSaving, -totalSpending]);

  const spendingByCategoryMap = new Map<string, number[]>();
  spendingTransactions.forEach(t => {
    const category = categoryLabel(t);
    const list = spendingByCategoryMap.get(category) || [];
    list.push(t.amount);
    spendingByCategoryMap.set(category, list);
  });

  const spendingByCategory = Array.from(spendingByCategoryMap.entries()).map(([category, amounts]) => {
    const amount = sumMoney(amounts);
    return { category, amount, percentage: safeRatioPct(amount, totalSpending) };
  }).sort((a, b) => b.amount - a.amount);

  const weeklyTrends = calculateWeeklyTrends(transactionsInUSD);

  const daysWithTransactions = new Set(transactionsInUSD.map(t => t.date?.split('T')[0])).size;
  const averageDailySpending = daysWithTransactions > 0
    ? roundMoney(totalSpending / daysWithTransactions, displayCurrency)
    : 0;
  const biggestExpenseCategory = spendingByCategory[0]?.category || '';
  // Share of tracked outflow (spending + saving) that went to saving.
  const savingsRate = safeRatioPct(totalSaving, sumMoney([totalSpending, totalSaving]));

  return {
    totalSpending,
    totalSaving,
    netAmount,
    spendingByCategory,
    weeklyTrends,
    averageDailySpending,
    biggestExpenseCategory,
    savingsRate
  };
}

function calculateWeeklyTrends(transactions: (Transaction & { amount: number })[]): { week: string; spending: number; saving: number }[] {
  const weeks: { [key: string]: { spending: number[]; saving: number[] } } = {};
  const now = new Date();

  for (let i = 3; i >= 0; i--) {
    const date = new Date(now);
    date.setDate(date.getDate() - i * 7);
    const weekKey = `Week ${4 - i}`;
    weeks[weekKey] = { spending: [], saving: [] };
  }

  transactions.forEach(transaction => {
    if (!transaction.date) return;
    const transactionDate = new Date(transaction.date);
    const diffTime = Math.abs(now.getTime() - transactionDate.getTime());
    const diffWeeks = Math.ceil(diffTime / (1000 * 60 * 60 * 24 * 7));

    if (diffWeeks <= 4) {
      const weekKey = `Week ${5 - diffWeeks}`;
      if (weeks[weekKey]) {
        if (transaction.type === 'Spending') {
          weeks[weekKey].spending.push(transaction.amount || 0);
        } else {
          weeks[weekKey].saving.push(transaction.amount || 0);
        }
      }
    }
  });

  return Object.entries(weeks).map(([week, data]) => ({
    week,
    spending: sumMoney(data.spending),
    saving: sumMoney(data.saving)
  }));
}

export function calculateGoalProgress(goals: Goal[], exchangeRate: number = DEFAULT_EXCHANGE_RATE): GoalProgress {
  const statuses = goals.map(g => getGoalEffectiveStatus(g));
  const active = statuses.filter(s => s === 'Active').length;
  const completed = statuses.filter(s => s === 'Completed').length;
  const failed = statuses.filter(s => s === 'Failed').length;

  const totalSaved = sumMoney(goals.map(g => convertToUSD(g.current_amount || 0, g.target_currency || 'USD', exchangeRate)));
  const totalTarget = sumMoney(goals.map(g => convertToUSD(g.target_amount || 0, g.target_currency || 'USD', exchangeRate)));
  const overallProgress = safeRatioPct(totalSaved, totalTarget);

  return {
    active,
    completed,
    failed,
    totalSaved,
    totalTarget,
    overallProgress
  };
}

export function analyzeSalary(salary: Salary, allocations: SalaryAllocation[], exchangeRate: number = DEFAULT_EXCHANGE_RATE): SalaryAnalysis {
  const totalSalary = convertToUSD(salary.base_salary || 0, (salary.currency as 'USD' | 'LBP') || 'USD', exchangeRate);
  // Allocation amounts are in the salary's own currency (derived from base x %): convert like the salary.
  const salaryCurrency = (salary.currency as Currency) || 'USD';
  const amountOf = (a: SalaryAllocation) => convertToUSD(allocationAmount(salary.base_salary, a.percentage, salaryCurrency), salaryCurrency, exchangeRate);
  const totalAllocated = sumMoney(allocations.map(amountOf));
  const allocationPercentage = safeRatioPct(totalAllocated, totalSalary);
  const unallocatedAmount = sumMoney([totalSalary, -totalAllocated]);

  const allocationsByCategory = allocations.map(alloc => ({
    category: alloc.category || 'Uncategorized',
    amount: amountOf(alloc),
    percentage: safeRatioPct(amountOf(alloc), totalAllocated)
  }));

  return {
    totalSalary,
    totalAllocated,
    allocationPercentage,
    unallocatedAmount,
    allocationsByCategory
  };
}

export function analyzeBudgetPerformance(
  transactions: Transaction[],
  salary: Salary,
  allocations: SalaryAllocation[],
  exchangeRate: number = DEFAULT_EXCHANGE_RATE
): {
  isOverBudget: boolean;
  overspentCategories: string[];
  remainingBudget: number;
  budgetUtilization: number;
} {
  const financialSummary = calculateFinancialSummary(transactions, 'USD', exchangeRate);
  const salaryAnalysis = analyzeSalary(salary, allocations, exchangeRate);

  const totalBudget = salaryAnalysis.totalAllocated;
  const actualSpending = financialSummary.totalSpending;
  const remainingBudget = sumMoney([totalBudget, -actualSpending]);
  const budgetUtilization = safeRatioPct(actualSpending, totalBudget);

  const overspentCategories = allocations
    .filter(alloc => {
      const actualSpendingEntry = financialSummary.spendingByCategory.find(s => s.category === alloc.category);
      const actualSpending = actualSpendingEntry?.amount || 0;
      const currency = (salary.currency as Currency) || 'USD';
      const allocated = convertToUSD(allocationAmount(salary.base_salary, alloc.percentage, currency), currency, exchangeRate);
      return actualSpending > allocated;
    })
    .map(alloc => alloc.category || 'Other');

  const isOverBudget = actualSpending > totalBudget;

  return {
    isOverBudget,
    overspentCategories,
    remainingBudget,
    budgetUtilization
  };
}

export function calculateFinancialHealthScore(
  summary: FinancialSummary,
  goalProgress: GoalProgress,
  budgetPerformance: { isOverBudget: boolean; budgetUtilization: number }
): {
  score: number;
  grade: 'A' | 'B' | 'C' | 'D' | 'F';
  factors: {
    savingsRate: number;
    budgetAdherence: number;
    goalProgress: number;
    spendingConsistency: number;
  };
} {
  const savingsRateScore = Math.min(summary.savingsRate / 20 * 100, 100);

  let budgetAdherenceScore = 100;
  if (budgetPerformance.isOverBudget) {
    budgetAdherenceScore = Math.max(0, 100 - (budgetPerformance.budgetUtilization - 100) * 2);
  }

  const goalProgressScore = goalProgress.overallProgress;

  const spendingConsistencyScore = summary.averageDailySpending > 0
    ? Math.min(100, 50 / summary.averageDailySpending * 100)
    : 100;

  const factors = {
    savingsRate: savingsRateScore,
    budgetAdherence: budgetAdherenceScore,
    goalProgress: goalProgressScore,
    spendingConsistency: spendingConsistencyScore
  };

  const score = (
    savingsRateScore * 0.4 +
    budgetAdherenceScore * 0.3 +
    goalProgressScore * 0.2 +
    spendingConsistencyScore * 0.1
  );

  let grade: 'A' | 'B' | 'C' | 'D' | 'F';
  if (score >= 90) grade = 'A';
  else if (score >= 80) grade = 'B';
  else if (score >= 70) grade = 'C';
  else if (score >= 60) grade = 'D';
  else grade = 'F';

  return { score, grade, factors };
}
