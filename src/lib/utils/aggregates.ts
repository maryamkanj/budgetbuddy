/**
 * Folds rows from the get_transaction_aggregates RPC (sums per bucket, type,
 * category and currency) into display numbers.
 *
 * Rule: sum natively per currency first, then convert each currency group
 * once with convertMoney. This keeps rounding to one step per group.
 */
import { Currency, convertMoney, roundMoney, safeRatioPct, sumMoney, toNumber } from '@/lib/utils/money'
import type { WalletKind } from '@/lib/utils/wallets'

export interface AggregateRow {
  bucket_start: string
  /** Saving = a transfer between wallets (shown as 'Transfer'): never counted as spending. */
  type: 'Spending' | 'Saving' | 'Income'
  category_label: string
  currency: Currency
  /**
   * Transfers only (012): 1 = into savings/investment, -1 = out of them,
   * 0 = not saving. Missing (before 012) counts as 1, the old behaviour.
   */
  saving_sign?: number | null
  total: number | string
  tx_count: number | string
}

const SAVINGS_KINDS: ReadonlySet<WalletKind> = new Set(['savings', 'investment'])

/**
 * How a transfer counts toward "saved": 1 into a savings/investment wallet
 * from another kind, -1 out of one to another kind, 0 otherwise (Bank <->
 * Cash, Savings <-> Investment). Same rule as get_transaction_aggregates.
 */
export function savingSign(fromKind: WalletKind | null | undefined, toKind: WalletKind | null | undefined): -1 | 0 | 1 {
  const into = toKind && SAVINGS_KINDS.has(toKind) ? 1 : 0
  const outOf = fromKind && SAVINGS_KINDS.has(fromKind) ? 1 : 0
  return (into - outOf) as -1 | 0 | 1
}

/** Transfer rows carry their signed amount, so summing them gives what was saved. */
function withSavedAmounts(rows: AggregateRow[]): AggregateRow[] {
  return rows.map((r) => {
    if (r.type !== 'Saving') return r
    const sign = r.saving_sign ?? 1
    return sign === 1 ? r : { ...r, total: toNumber(r.total) * sign }
  })
}

export interface AggregateTotals {
  totalIncome: number
  totalSpending: number
  /** Net into savings/investment wallets (can be negative) */
  totalSaving: number
  /** income - spending: what is left (negative = overspent) */
  netAmount: number
  /** saved / income as a percentage; null when there is no income */
  savingsRate: number | null
  /** Spending and saving rows (income is not counted) */
  count: number
}

export interface CategoryAmount {
  category: string
  amount: number
  percentage: number
}

export interface BucketAmount {
  bucket: string
  income: number
  spending: number
  saving: number
}

/** Sums rows by key: native per currency, then converted and added up. */
function convertGrouped(
  rows: AggregateRow[],
  key: (r: AggregateRow) => string,
  display: Currency,
  rate: number
): Map<string, number> {
  const native = new Map<string, { key: string; currency: Currency; values: number[] }>()
  for (const r of rows) {
    const k = key(r)
    const nk = `${k}\u0000${r.currency}`
    const entry = native.get(nk) ?? { key: k, currency: r.currency, values: [] }
    entry.values.push(toNumber(r.total))
    native.set(nk, entry)
  }
  const converted = new Map<string, number[]>()
  for (const { key: k, currency, values } of native.values()) {
    const list = converted.get(k) ?? []
    list.push(convertMoney(sumMoney(values), currency, display, rate))
    converted.set(k, list)
  }
  const out = new Map<string, number>()
  for (const [k, list] of converted) out.set(k, sumMoney(list))
  return out
}

export function summarizeTotals(rows: AggregateRow[], display: Currency, rate: number): AggregateTotals {
  const byType = convertGrouped(withSavedAmounts(rows), (r) => r.type, display, rate)
  const totalIncome = byType.get('Income') ?? 0
  const totalSpending = byType.get('Spending') ?? 0
  const totalSaving = byType.get('Saving') ?? 0
  const count = rows.filter((r) => r.type !== 'Income').reduce((n, r) => n + toNumber(r.tx_count), 0)
  return {
    totalIncome,
    totalSpending,
    totalSaving,
    netAmount: sumMoney([totalIncome, -totalSpending]),
    savingsRate: savingsRate(totalSaving, totalIncome),
    count,
  }
}

/** saved / income as a percentage (1 decimal); null when there is no income to compare with. */
export function savingsRate(saved: number, income: number): number | null {
  if (toNumber(income) <= 0) return null
  return Math.round(safeRatioPct(saved, income) * 10) / 10
}

/** Whole days from `from` to the earlier of `to` and `today`, both ends included (at least 1). */
export function elapsedDays(from: string, to: string, today: string): number {
  const end = to < today ? to : today
  const days = Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1
  return Number.isFinite(days) && days > 0 ? days : 1
}

/** Average spending per day over the days of the period that have passed. */
export function avgDailySpending(totalSpending: number, days: number, display: Currency): number {
  return days > 0 ? roundMoney(toNumber(totalSpending) / days, display) : 0
}

/** Spending per category label, largest first, with share of total spending. */
export function spendingByCategory(rows: AggregateRow[], display: Currency, rate: number): CategoryAmount[] {
  const spending = rows.filter((r) => r.type === 'Spending')
  const byCat = convertGrouped(spending, (r) => r.category_label || 'Other', display, rate)
  const total = sumMoney([...byCat.values()])
  return [...byCat.entries()]
    .map(([category, amount]) => ({ category, amount, percentage: safeRatioPct(amount, total) }))
    .filter((c) => c.amount > 0)
    .sort((a, b) => b.amount - a.amount || a.category.localeCompare(b.category))
}

/** One entry per requested bucket start (zeros where there is no data), in the given order. */
export function bucketSeries(
  rows: AggregateRow[],
  bucketStarts: string[],
  display: Currency,
  rate: number
): BucketAmount[] {
  const sums = convertGrouped(withSavedAmounts(rows), (r) => `${r.bucket_start}|${r.type}`, display, rate)
  return bucketStarts.map((bucket) => ({
    bucket,
    income: sums.get(`${bucket}|Income`) ?? 0,
    spending: sums.get(`${bucket}|Spending`) ?? 0,
    saving: sums.get(`${bucket}|Saving`) ?? 0,
  }))
}

/** Rows whose bucket starts on `bucket` (e.g. one month out of a year of monthly rows). */
export function rowsInBucket(rows: AggregateRow[], bucket: string): AggregateRow[] {
  return rows.filter((r) => r.bucket_start === bucket)
}
