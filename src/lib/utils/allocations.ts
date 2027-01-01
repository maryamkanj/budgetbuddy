import { Currency, roundMoney, toNumber } from '@/lib/utils/money';

/*
 * Salary allocation math. Percentages are summed in basis points (1/100 of a
 * percent) so 33.33 + 33.33 + 33.34 is exactly 100 and 100.01 is caught.
 * allocated_amount is always derived from base_salary x percentage: the server
 * computes it on write and the UI recomputes it on read, so it cannot drift.
 */

const MAX_BP = 100 * 100;

const toBp = (percentage: unknown) => Math.round(toNumber(percentage) * 100);

type AllocationLike = { id?: string; percentage: number | string | null };

/** Sum of percentages, optionally ignoring one allocation (the one being edited). */
export function totalAllocatedPercentage(allocations: ReadonlyArray<AllocationLike>, excludeId?: string): number {
  const bp = allocations.reduce((acc, a) => (a.id !== undefined && a.id === excludeId ? acc : acc + toBp(a.percentage)), 0);
  return bp / 100;
}

/** Percentage still free on this salary. */
export function remainingPercentage(allocations: ReadonlyArray<AllocationLike>, excludeId?: string): number {
  return Math.max(0, MAX_BP - Math.round(totalAllocatedPercentage(allocations, excludeId) * 100)) / 100;
}

/** True if adding (or changing one allocation to) `percentage` keeps the total at or under 100%. */
export function fitsWithinSalary(allocations: ReadonlyArray<AllocationLike>, percentage: number, excludeId?: string): boolean {
  return Math.round(totalAllocatedPercentage(allocations, excludeId) * 100) + toBp(percentage) <= MAX_BP;
}

/** Amount for an allocation, in the salary's currency. */
export function allocationAmount(baseSalary: number | string | null, percentage: number | string | null, currency: Currency | string | null): number {
  const cur: Currency = currency === 'LBP' ? 'LBP' : 'USD';
  return roundMoney((toNumber(baseSalary) * toNumber(percentage)) / 100, cur);
}

/** Allocations that are saving, not spending: plan lines with no category_id (no "spent"). */
export const PLAN_ONLY_CATEGORIES = ['Savings', 'Investments'] as const
const PLAN_PREFIX = 'plan:'

export interface BudgetCategoryOption {
  /** Select value: the category id, or 'plan:<name>' for a plan line */
  value: string
  label: string
  categoryId: string | null
}

type CategoryLike = { id: string; name: string; kind: string; user_id: string | null }

/**
 * What an allocation can be: every spending category (the user's own wins
 * over a system one with the same name), then the plan-only lines.
 */
export function budgetCategoryOptions(categories: readonly CategoryLike[]): BudgetCategoryOption[] {
  const byName = new Map<string, CategoryLike>()
  for (const c of categories) {
    if (c.kind !== 'expense') continue
    const key = c.name.trim().toLowerCase()
    const seen = byName.get(key)
    if (!seen || (seen.user_id === null && c.user_id !== null)) byName.set(key, c)
  }
  const options: BudgetCategoryOption[] = [...byName.values()].map(c => ({ value: c.id, label: c.name, categoryId: c.id }))
  for (const name of PLAN_ONLY_CATEGORIES) {
    if (!byName.has(name.toLowerCase())) options.push({ value: `${PLAN_PREFIX}${name}`, label: name, categoryId: null })
  }
  return options
}

/** The select value of an existing allocation. */
export function allocationOptionValue(allocation: { category: string; category_id: string | null }): string {
  return allocation.category_id ?? `${PLAN_PREFIX}${allocation.category}`
}
