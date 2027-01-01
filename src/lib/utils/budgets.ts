/**
 * Allocations as budgets: each allocation linked to a spending category is a
 * budget for this pay period. Spent = Spending in that category from the
 * salary's wallet, from the last salary payment (or the 1st of this month when
 * none is recorded) up to today. Pure, date-only strings ('YYYY-MM-DD').
 */
import { monthRange } from '@/lib/utils/date'
import { roundMoney, sumMoney, toNumber, type Currency } from '@/lib/utils/money'
import { allocationAmount } from '@/lib/utils/allocations'

/** Amber from this share of the budget, red above 100%. */
export const BUDGET_WARNING_PCT = 80

export type BudgetStatus = 'ok' | 'warning' | 'over'

/** ok under 80%, warning from 80% up to 100% (included), over above 100%. */
export function budgetStatus(spent: number, planned: number): BudgetStatus {
  const s = toNumber(spent)
  const p = toNumber(planned)
  if (p <= 0) return s > 0 ? 'over' : 'ok'
  if (s > p) return 'over'
  return s * 100 >= p * BUDGET_WARNING_PCT ? 'warning' : 'ok'
}

/** Share of the budget spent, in whole percent (can pass 100). */
export function budgetPct(spent: number, planned: number): number {
  const p = toNumber(planned)
  if (p <= 0) return toNumber(spent) > 0 ? 100 : 0
  return Math.round((toNumber(spent) / p) * 100)
}

/** First day counted: the last payment date if it is not in the future, else the 1st of this month. */
export function budgetPeriodStart(lastPaymentDate: string | null, today: string): string {
  if (lastPaymentDate && lastPaymentDate <= today) return lastPaymentDate
  return monthRange(today).from
}

export interface BudgetSalary {
  id: string
  salary_name: string | null
  base_salary: number
  currency: string
  wallet_id: string | null
}

export interface BudgetAllocation {
  id: string
  salary_id: string
  category: string
  category_id: string | null
  percentage: number
}

export interface SpendingRow {
  wallet_id: string
  category_id: string
  date: string
  amount: number | string
}

export interface Budget {
  allocationId: string
  salaryId: string
  salaryName: string
  category: string
  categoryId: string
  currency: Currency
  planned: number
  spent: number
  /** Whole percent of the budget spent */
  pct: number
  status: BudgetStatus
  /** First day counted */
  from: string
}

/**
 * One budget per allocation that has a spending category and whose salary is
 * paid into a wallet. lastPaymentDates: salary id -> latest payment date.
 */
export function buildBudgets(
  salaries: readonly BudgetSalary[],
  allocations: readonly BudgetAllocation[],
  lastPaymentDates: ReadonlyMap<string, string>,
  spending: readonly SpendingRow[],
  today: string
): Budget[] {
  const byId = new Map(salaries.map(s => [s.id, s]))
  const budgets: Budget[] = []
  for (const a of allocations) {
    const salary = byId.get(a.salary_id)
    if (!salary || !salary.wallet_id || !a.category_id) continue
    const currency: Currency = salary.currency === 'LBP' ? 'LBP' : 'USD'
    const from = budgetPeriodStart(lastPaymentDates.get(salary.id) ?? null, today)
    const spent = roundMoney(sumMoney(
      spending
        .filter(t => t.wallet_id === salary.wallet_id && t.category_id === a.category_id && t.date >= from && t.date <= today)
        .map(t => toNumber(t.amount))
    ), currency)
    const planned = allocationAmount(salary.base_salary, a.percentage, currency)
    budgets.push({
      allocationId: a.id,
      salaryId: salary.id,
      salaryName: salary.salary_name || 'Salary',
      category: a.category,
      categoryId: a.category_id,
      currency,
      planned,
      spent,
      pct: budgetPct(spent, planned),
      status: budgetStatus(spent, planned),
      from,
    })
  }
  return budgets
}

/** Fullest budgets first (for the dashboard list). */
export function sortByFullest(budgets: readonly Budget[]): Budget[] {
  return [...budgets].sort((a, b) => b.pct - a.pct || a.category.localeCompare(b.category))
}
