import { describe, expect, it } from 'vitest'
import { categoryTrends, categoryTrendsCsv, monthlyReportCsv, monthlyReports } from './reportData'
import type { AggregateRow } from './aggregates'

const row = (bucket_start: string, type: 'Spending' | 'Saving', total: number, category_label = 'Food') =>
  ({ bucket_start, type, category_label, currency: 'USD', total, tx_count: 1 }) as AggregateRow

describe('report data', () => {
  it('gives twelve months with saved, spent and net', () => {
    const months = monthlyReports([row('2026-02-01', 'Saving', 100), row('2026-02-01', 'Spending', 40)], '2026', 90000)
    expect(months).toHaveLength(12)
    expect(months[1]).toEqual({ month: 'Feb', saved: 100, spent: 40, net: 60, netRatio: 60 })
    expect(monthlyReportCsv(months).split('\n')[2]).toBe('"Feb",100,40,60,60.00')
  })

  it('compares spending by category and escapes names in the CSV', () => {
    const rows = [row('2026-02-01', 'Spending', 30, '=x'), row('2026-01-01', 'Spending', 20, '=x')]
    const trends = categoryTrends(rows, { current: '2026-02-01', previous: '2026-01-01' }, 90000)
    expect(trends[0]).toMatchObject({ current: 30, previous: 20, change: 10, changePercent: 50 })
    expect(categoryTrendsCsv(trends)).toContain(`"'=x",30,20,10,50.00`)
  })
})
