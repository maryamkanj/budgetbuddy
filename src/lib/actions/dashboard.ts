'use server'

import { getCurrentUser } from '@/lib/db/auth'
import { createServerSupabase } from '@/lib/db/server'
import { unstable_noStore as noStore } from 'next/cache'
import { ActionResult, mapError } from '@/lib/actions/actionUtils'
import type { Database } from '@/types/database'
import { fetchAggregates, getUserToday } from '@/lib/db/aggregates'
import { addDays, lastWeekStarts } from '@/lib/utils/date'
import { fetchPeriodTotals } from '@/lib/db/periods'
import { parsePeriod, type Period } from '@/lib/utils/periods'
import type { AggregateRow } from '@/lib/utils/aggregates'
import { fetchWalletsWithBalances } from '@/lib/db/wallets'
import type { WalletWithBalance } from '@/lib/utils/wallets'
import { fetchBudgets } from '@/lib/db/budgets'
import type { Budget } from '@/lib/utils/budgets'

/** Number of weekly buckets shown in the dashboard trends chart. */
const TREND_WEEKS = 4

export interface DashboardStats {
  /** The chosen period's sums (month buckets), in native currencies. */
  periodRows: AggregateRow[]
  period: Period
  /** e.g. 'JANUARY 2027', '2027', 'ALL TIME' */
  periodLabel: string
  /** First and last day of the period (null: "all time" with no transactions) */
  periodFrom: string | null
  periodTo: string | null
  /** Weekly sums covering weekStarts, in native currencies. */
  weekRows: AggregateRow[]
  /** Starts of the weeks shown in the trends chart, oldest first. */
  weekStarts: string[]
}

type Tables = Database['public']['Tables']

export interface DashboardData {
  /** The 10 most recent transactions (totals come from stats). */
  transactions: Tables['transactions']['Row'][]
  goals: Tables['goals']['Row'][]
  salaries: Tables['salaries']['Row'][]
  /** All wallets (archived included) with computed balances */
  wallets: WalletWithBalance[]
  /** This pay period's budgets of every salary */
  budgets: Budget[]
  stats: DashboardStats
}

export async function getDashboardDataAction(rawPeriod: unknown = 'month'): Promise<ActionResult<DashboardData>> {
  noStore()
  try {
    const supabase = await createServerSupabase()
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Not authenticated' }
    const today = await getUserToday()
    const period = parsePeriod(rawPeriod)
    const weekStarts = lastWeekStarts(today, TREND_WEEKS)
    const weeksTo = addDays(weekStarts[weekStarts.length - 1], 6)

    const [tRes, gRes, sRes, totals, weekRows, wallets, budgets] = await Promise.all([
      // Recent list only: totals come from the aggregates below.
      supabase.from('transactions')
        .select('*')
        .eq('user_id', user.id)
        .order('date', { ascending: false })
        .order('id', { ascending: false })
        .limit(10),

      supabase.from('goals')
        .select('*')
        .eq('user_id', user.id)
        .order('deadline', { ascending: true }),

      supabase.from('salaries')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false }),

      fetchPeriodTotals(supabase, user.id, period, today),
      fetchAggregates(supabase, weekStarts[0], weeksTo, 'week'),
      fetchWalletsWithBalances(supabase, user.id),
      fetchBudgets(supabase, user.id, today),
    ])

    if (tRes.error) throw tRes.error
    if (gRes.error) throw gRes.error
    if (sRes.error) throw sRes.error

    const stats: DashboardStats = {
      periodRows: totals.rows, period, periodLabel: totals.label, periodFrom: totals.from, periodTo: totals.to, weekRows, weekStarts,
    }

    return {
      success: true,
      data: {
        transactions: tRes.data,
        goals: gRes.data,
        salaries: sRes.data,
        wallets,
        budgets,
        stats
      }
    }
  } catch (err: unknown) {
    return { success: false, error: mapError(err, 'dashboard', 'Server error') }
  }
}
