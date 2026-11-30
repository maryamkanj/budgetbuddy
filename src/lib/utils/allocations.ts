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
