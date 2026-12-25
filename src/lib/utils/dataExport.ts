import type { Database } from '@/types/database'
import { categoryLabel } from '@/lib/utils/category'
import { csvCell } from '@/lib/utils/exportSafe'
import { getGoalEffectiveStatus } from '@/lib/utils/goals'

type Tables = Database['public']['Tables']

export interface ExportData {
  profile: Tables['users']['Row']
  transactions: Tables['transactions']['Row'][]
  goals: Tables['goals']['Row'][]
  salaries: (Tables['salaries']['Row'] & { salary_allocations: Tables['salary_allocations']['Row'][] })[]
}

/** Numbers go in bare so spreadsheets can sum them; all text goes through csvCell. */
type Value = string | number | null | undefined
const line = (values: Value[]) => values.map(v => (typeof v === 'number' ? String(v) : csvCell(v))).join(',')

function section(title: string, header: string, rows: Value[][]): string {
  if (rows.length === 0) return ''
  return `${title}\n${header}\n${rows.map(line).join('\n')}\n\n`
}

/** The "download my data" file: profile, transactions, goals, salaries and allocations. */
export function buildDataExportCsv({ profile, transactions, goals, salaries }: ExportData): string {
  return [
    '--- BUDGETBUDDY DATA EXPORT ---\n\n',
    section('PROFILE', 'Name,Email,Subscription,Joined Date', [
      [profile.name, profile.email, profile.subscription_tier, profile.created_at],
    ]),
    section('TRANSACTIONS', 'Date,Type,Category,Amount,Currency,Note',
      transactions.map(t => [t.date, t.type, categoryLabel(t), t.amount, t.currency, t.note])),
    section('FINANCIAL GOALS', 'Title,Target,Current,Currency,Status,Deadline',
      goals.map(g => [g.title, g.target_amount, g.current_amount, g.target_currency, getGoalEffectiveStatus(g), g.deadline])),
    section('SALARY RECORDS', 'Nickname,Company,Base Salary,Currency',
      salaries.map(s => [s.salary_name, s.company_name, s.base_salary, s.currency])),
    section('SALARY ALLOCATIONS', 'Salary,Category,Percentage,Amount,Currency',
      salaries.flatMap(s => s.salary_allocations.map(a => [s.salary_name, a.category, a.percentage, a.allocated_amount, s.currency]))),
  ].join('')
}
