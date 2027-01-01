import { AggregateRow, bucketSeries, rowsInBucket, savingsRate, spendingByCategory } from '@/lib/utils/aggregates'
import { convertMoney, safeRatioPct, sumMoney, type Currency } from '@/lib/utils/money'
import { csvCell } from '@/lib/utils/exportSafe'

/** One month of the selected year, in USD. */
export interface MonthlyReport {
  month: string
  income: number
  spent: number
  saved: number
  /** income - spent: left over (negative = overspent) */
  net: number
  /** saved / income in %, null when there was no income */
  savingsRate: number | null
}

/** Spending out of one wallet over the year. */
export interface WalletSpending {
  wallet: string
  currency: Currency
  /** In the wallet's own currency */
  spent: number
  spentUsd: number
}

export interface CategoryTrend {
  category: string
  current: number
  previous: number
  change: number
  changePercent: number
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export function monthlyReports(yearRows: AggregateRow[], year: string, rate: number): MonthlyReport[] {
  const starts = MONTHS.map((_, i) => `${year}-${String(i + 1).padStart(2, '0')}-01`)
  return bucketSeries(yearRows, starts, 'USD', rate).map((b, i) => {
    return {
      month: MONTHS[i],
      income: b.income,
      spent: b.spending,
      saved: b.saving,
      net: sumMoney([b.income, -b.spending]),
      savingsRate: savingsRate(b.saving, b.income),
    }
  })
}

/** Spending per wallet (native sums from the server), largest first in USD. */
export function walletSpending(
  rows: ReadonlyArray<{ name: string; currency: Currency; total: number }>,
  rate: number
): WalletSpending[] {
  return rows
    .filter(r => r.total > 0)
    .map(r => ({ wallet: r.name, currency: r.currency, spent: r.total, spentUsd: convertMoney(r.total, r.currency, 'USD', rate) }))
    .sort((a, b) => b.spentUsd - a.spentUsd || a.wallet.localeCompare(b.wallet))
}

/** Spending only: the reference month against the month before it. */
export function categoryTrends(
  trendRows: AggregateRow[],
  months: { current: string; previous: string },
  rate: number
): CategoryTrend[] {
  const current = spendingByCategory(rowsInBucket(trendRows, months.current), 'USD', rate)
  const previous = spendingByCategory(rowsInBucket(trendRows, months.previous), 'USD', rate)
  const names = new Set([...current, ...previous].map(c => c.category))

  return [...names].map(category => {
    const cur = current.find(c => c.category === category)?.amount ?? 0
    const prev = previous.find(c => c.category === category)?.amount ?? 0
    const change = sumMoney([cur, -prev])
    return { category, current: cur, previous: prev, change, changePercent: safeRatioPct(change, prev) }
  }).sort((a, b) => b.current - a.current)
}

const csv = (rows: (string | number)[][]) => rows.map(r => r.join(',')).join('\n')

const rateCell = (rate: number | null) => (rate === null ? '' : rate.toFixed(1))

/** Monthly income, spending, saving, net and savings rate; then spending per wallet. */
export function monthlyReportCsv(reports: MonthlyReport[], wallets: WalletSpending[] = []): string {
  const months = csv([
    ['Month', 'Income (USD)', 'Spent (USD)', 'Saved (USD)', 'Net (USD)', 'Savings Rate (%)'],
    ...reports.map(r => [csvCell(r.month), r.income, r.spent, r.saved, r.net, rateCell(r.savingsRate)]),
  ])
  if (wallets.length === 0) return months
  return `${months}

${csv([
    ['Wallet', 'Currency', 'Spent', 'Spent (USD)'],
    ...wallets.map(w => [csvCell(w.wallet), w.currency, w.spent, w.spentUsd]),
  ])}`
}

export function categoryTrendsCsv(trends: CategoryTrend[]): string {
  return csv([
    ['Category', 'This Month (USD)', 'Last Month (USD)', 'Change (USD)', 'Change (%)'],
    ...trends.map(t => [csvCell(t.category), t.current, t.previous, t.change, t.changePercent.toFixed(2)]),
  ])
}
