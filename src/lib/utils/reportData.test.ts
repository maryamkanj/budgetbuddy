import { describe, expect, it } from 'vitest'
import { categoryTrends, categoryTrendsCsv, monthlyReportCsv, monthlyReports, walletSpending } from './reportData'
import type { AggregateRow } from './aggregates'

const row = (bucket_start: string, type: AggregateRow['type'], total: number, category_label = 'Food', currency: 'USD' | 'LBP' = 'USD') =>
  ({ bucket_start, type, category_label, currency, total, tx_count: 1 }) as AggregateRow

describe('report data', () => {
  it('gives twelve months with income, spent, saved, net = income - spent and the savings rate', () => {
    const months = monthlyReports([
      row('2026-02-01', 'Income', 2000, 'Salary'),
      row('2026-02-01', 'Income', 9_000_000, 'Salary', 'LBP'), // 100 USD
      row('2026-02-01', 'Saving', 420, 'Other'),
      row('2026-02-01', 'Spending', 40),
    ], '2026', 90000)
    expect(months).toHaveLength(12)
    expect(months[1]).toEqual({ month: 'Feb', income: 2100, spent: 40, saved: 420, net: 2060, savingsRate: 20 })
    const csv = monthlyReportCsv(months)
    expect(csv.split('\n')[0]).toBe('Month,Income (USD),Spent (USD),Saved (USD),Net (USD),Savings Rate (%)')
    expect(csv.split('\n')[2]).toBe('"Feb",2100,40,420,2060,20.0')
  })

  it('has no savings rate in a month without income, and counts transfers only as saving', () => {
    const months = monthlyReports([row('2026-03-01', 'Saving', 100, 'Other'), row('2026-03-01', 'Spending', 40)], '2026', 90000)
    expect(months[2]).toEqual({ month: 'Mar', income: 0, spent: 40, saved: 100, net: -40, savingsRate: null })
    expect(monthlyReportCsv(months).split('\n')[3]).toBe('"Mar",0,40,100,-40,')
  })

  it('lists spending per wallet in USD, largest first, and appends it to the CSV', () => {
    const wallets = walletSpending([
      { name: 'Pay', currency: 'USD', total: 300 },
      { name: '=Cash', currency: 'LBP', total: 45_000_000 }, // 500 USD
      { name: 'Unused', currency: 'USD', total: 0 },
    ], 90000)
    expect(wallets).toEqual([
      { wallet: '=Cash', currency: 'LBP', spent: 45_000_000, spentUsd: 500 },
      { wallet: 'Pay', currency: 'USD', spent: 300, spentUsd: 300 },
    ])
    const csv = monthlyReportCsv(monthlyReports([], '2026', 90000), wallets)
    expect(csv).toContain(`Wallet,Currency,Spent,Spent (USD)\n"'=Cash",LBP,45000000,500\n"Pay",USD,300,300`)
  })

  it('compares spending by category this month vs last month and escapes names in the CSV', () => {
    const rows = [row('2026-02-01', 'Spending', 30, '=x'), row('2026-01-01', 'Spending', 20, '=x'), row('2026-02-01', 'Saving', 99, '=x')]
    const trends = categoryTrends(rows, { current: '2026-02-01', previous: '2026-01-01' }, 90000)
    expect(trends).toHaveLength(1)
    expect(trends[0]).toMatchObject({ current: 30, previous: 20, change: 10, changePercent: 50 })
    const csv = categoryTrendsCsv(trends)
    expect(csv.split('\n')[0]).toBe('Category,This Month (USD),Last Month (USD),Change (USD),Change (%)')
    expect(csv).toContain(`"'=x",30,20,10,50.00`)
  })
})
