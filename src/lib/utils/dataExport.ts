import type { Database } from '@/types/database'
import { categoryLabel, categoryNameMap } from '@/lib/utils/category'
import { TYPE_LABEL } from '@/lib/utils/transactionFilters'
import { csvCell } from '@/lib/utils/exportSafe'
import { getGoalEffectiveStatus } from '@/lib/utils/goals'

type Tables = Database['public']['Tables']

export interface ExportData {
  profile: Tables['users']['Row']
  transactions: Tables['transactions']['Row'][]
  goals: Tables['goals']['Row'][]
  salaries: (Tables['salaries']['Row'] & { salary_allocations: Tables['salary_allocations']['Row'][] })[]
  wallets: Tables['wallets']['Row'][]
  /** System and own categories, to name each transaction's category. */
  categories: Pick<Tables['categories']['Row'], 'id' | 'name'>[]
}

/** Numbers go in bare so spreadsheets can sum them; all text goes through csvCell. */
type Value = string | number | null | undefined
const line = (values: Value[]) => values.map(v => (typeof v === 'number' ? String(v) : csvCell(v))).join(',')

function section(title: string, header: string, rows: Value[][]): string {
  if (rows.length === 0) return ''
  return `${title}\n${header}\n${rows.map(line).join('\n')}\n\n`
}

/** The "download my data" file: profile, transactions (with wallets), wallets, goals, salaries and allocations. */
export function buildDataExportCsv({ profile, transactions, goals, salaries, wallets, categories }: ExportData): string {
  const categoryNames = categoryNameMap(categories)
  const walletName = new Map(wallets.map(w => [w.id, w.name]))
  const walletCurrency = new Map(wallets.map(w => [w.id, w.currency]))
  return [
    '--- BUDGETBUDDY DATA EXPORT ---\n\n',
    section('PROFILE', 'Name,Email,Subscription,Joined Date', [
      [profile.name, profile.email, profile.subscription_tier, profile.created_at],
    ]),
    section('TRANSACTIONS', 'Date,Type,Category,Amount,Currency,Wallet,To Wallet,Amount Received,Received Currency,Rate (LBP per USD),Note',
      transactions.map(t => [
        t.date, TYPE_LABEL[t.type], categoryLabel(t, categoryNames), t.amount, t.currency,
        walletName.get(t.wallet_id), t.to_wallet_id ? walletName.get(t.to_wallet_id) : null,
        t.to_wallet_id ? t.to_amount : null, t.to_wallet_id ? walletCurrency.get(t.to_wallet_id) : null,
        t.exchange_rate, t.note,
      ])),
    section('WALLETS', 'Name,Kind,Currency,Starting Balance,Archived',
      wallets.map(w => [w.name, w.kind, w.currency, w.opening_balance, w.archived_at ? 'Yes' : 'No'])),
    section('FINANCIAL GOALS', 'Title,Target,Current,Currency,Status,Deadline',
      goals.map(g => [g.title, g.target_amount, g.current_amount, g.target_currency, getGoalEffectiveStatus(g), g.deadline])),
    section('SALARY RECORDS', 'Nickname,Company,Base Salary,Currency',
      salaries.map(s => [s.salary_name, s.company_name, s.base_salary, s.currency])),
    section('SALARY ALLOCATIONS', 'Salary,Category,Percentage,Amount,Currency',
      salaries.flatMap(s => s.salary_allocations.map(a => [s.salary_name, a.category, a.percentage, a.allocated_amount, s.currency]))),
  ].join('')
}
