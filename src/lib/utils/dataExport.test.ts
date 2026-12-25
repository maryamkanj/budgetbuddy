import { describe, expect, it } from 'vitest'
import { buildDataExportCsv, type ExportData } from './dataExport'

const data = {
  profile: { name: 'A "B"', email: 'x@example.com', subscription_tier: 'Free', created_at: '2026-01-01' },
  transactions: [{ date: '2026-01-02', type: 'Spending', category: 'Food', user_category: null, amount: 12, currency: 'LBP', note: '=HYPERLINK("x")' }],
  goals: [{ title: '+cmd', target_amount: 100, current_amount: 100, target_currency: 'USD', status: 'Active', deadline: '2030-01-01' }],
  salaries: [{ salary_name: 'Main', company_name: null, base_salary: 2000, currency: 'USD', salary_allocations: [{ category: '@rent', percentage: 50, allocated_amount: 1000 }] }],
} as unknown as ExportData

describe('buildDataExportCsv', () => {
  const csv = buildDataExportCsv(data)

  it('keeps the currency next to every amount', () => {
    expect(csv).toContain('"2026-01-02","Spending","Food",12,"LBP",')
    expect(csv).toContain('100,100,"USD","Completed"')
    expect(csv).toContain(`"Main","'@rent",50,1000,"USD"`)
  })

  it('neutralises spreadsheet formulas and doubles quotes', () => {
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`)
    expect(csv).toContain(`"'+cmd"`)
    expect(csv).toContain('"A ""B"""')
  })

  it('leaves out empty sections', () => {
    const empty = buildDataExportCsv({ ...data, transactions: [], goals: [], salaries: [] })
    expect(empty).toContain('PROFILE')
    expect(empty).not.toContain('TRANSACTIONS')
    expect(empty).not.toContain('SALARY')
  })
})
