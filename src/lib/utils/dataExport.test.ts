import { describe, expect, it } from 'vitest'
import { buildDataExportCsv, type ExportData } from './dataExport'

const data = {
  profile: { name: 'A "B"', email: 'x@example.com', subscription_tier: 'Free', created_at: '2026-01-01' },
  transactions: [
    { date: '2026-01-02', type: 'Spending', category: 'Food', user_category: null, amount: 12, currency: 'LBP', wallet_id: 'w-lbp', to_wallet_id: null, to_amount: null, exchange_rate: null, note: '=HYPERLINK("x")' },
    { date: '2026-01-03', type: 'Saving', category: 'Other', user_category: null, amount: 100, currency: 'USD', wallet_id: 'w-pay', to_wallet_id: 'w-lbp', to_amount: 8800000, exchange_rate: 88000, note: null },
    { date: '2026-01-04', type: 'Saving', category: 'Other', user_category: null, amount: 30, currency: 'USD', wallet_id: 'w-pay', to_wallet_id: 'w-save', to_amount: 30, exchange_rate: null, note: null },
  ],
  wallets: [
    { id: 'w-pay', name: 'Pay', kind: 'salary', currency: 'USD', opening_balance: 0, archived_at: null },
    { id: 'w-lbp', name: 'Cash LL', kind: 'cash', currency: 'LBP', opening_balance: 500000, archived_at: null },
    { id: 'w-save', name: 'Savings', kind: 'savings', currency: 'USD', opening_balance: 0, archived_at: '2026-02-01' },
  ],
  goals: [{ title: '+cmd', target_amount: 100, current_amount: 100, target_currency: 'USD', status: 'Active', deadline: '2030-01-01' }],
  salaries: [{ salary_name: 'Main', company_name: null, base_salary: 2000, currency: 'USD', salary_allocations: [{ category: '@rent', percentage: 50, allocated_amount: 1000 }] }],
} as unknown as ExportData

describe('buildDataExportCsv', () => {
  const csv = buildDataExportCsv(data)

  it('keeps the currency next to every amount', () => {
    expect(csv).toContain('"2026-01-02","Spending","Food",12,"LBP","Cash LL","","","","",')
    expect(csv).toContain('100,100,"USD","Completed"')
    expect(csv).toContain(`"Main","'@rent",50,1000,"USD"`)
  })

  it('lists the wallets of every transaction, and what a transfer received', () => {
    expect(csv).toContain('Date,Type,Category,Amount,Currency,Wallet,To Wallet,Amount Received,Received Currency,Rate (LBP per USD),Note')
    expect(csv).toContain('"2026-01-03","Saving","Other",100,"USD","Pay","Cash LL",8800000,"LBP",88000,""')
    expect(csv).toContain('"2026-01-04","Saving","Other",30,"USD","Pay","Savings",30,"USD","",""')
    expect(csv).toContain('WALLETS\nName,Kind,Currency,Starting Balance,Archived')
    expect(csv).toContain('"Cash LL","cash","LBP",500000,"No"')
    expect(csv).toContain('"Savings","savings","USD",0,"Yes"')
  })

  it('neutralises spreadsheet formulas and doubles quotes', () => {
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`)
    expect(csv).toContain(`"'+cmd"`)
    expect(csv).toContain('"A ""B"""')
  })

  it('leaves out empty sections', () => {
    const empty = buildDataExportCsv({ ...data, transactions: [], goals: [], salaries: [], wallets: [] })
    expect(empty).toContain('PROFILE')
    expect(empty).not.toContain('TRANSACTIONS')
    expect(empty).not.toContain('SALARY')
    expect(empty).not.toContain('WALLETS')
  })
})
