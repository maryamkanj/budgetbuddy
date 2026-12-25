import { AggregateRow, bucketSeries, rowsInBucket, spendingByCategory } from '@/lib/utils/aggregates'
import { safeRatioPct, sumMoney } from '@/lib/utils/money'
import { csvCell } from '@/lib/utils/exportSafe'

/** One month of the selected year, in USD. */
export interface MonthlyReport {
  month: string
  saved: number
  spent: number
  /** saved - spent */
  net: number
  /** net as a percentage of saved. */
  netRatio: number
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
    const net = sumMoney([b.saving, -b.spending])
    return { month: MONTHS[i], saved: b.saving, spent: b.spending, net, netRatio: safeRatioPct(net, b.saving) }
  })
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

export function monthlyReportCsv(reports: MonthlyReport[]): string {
  return csv([
    ['Month', 'Saved (USD)', 'Spent (USD)', 'Net (USD)', 'Net / Saved (%)'],
    ...reports.map(r => [csvCell(r.month), r.saved, r.spent, r.net, r.netRatio.toFixed(2)]),
  ])
}

export function categoryTrendsCsv(trends: CategoryTrend[]): string {
  return csv([
    ['Category', 'Current Period (USD)', 'Previous Period (USD)', 'Change (USD)', 'Change (%)'],
    ...trends.map(t => [csvCell(t.category), t.current, t.previous, t.change, t.changePercent.toFixed(2)]),
  ])
}
