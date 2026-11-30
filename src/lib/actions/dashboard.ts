'use server'

import { createServerSupabase } from '@/lib/db/server'
import { unstable_noStore as noStore } from 'next/cache'
import { ActionResult, mapError } from '@/lib/actions/actionUtils'
import type { Database } from '@/types/database'
import { fetchAggregates, getUserToday } from '@/lib/db/aggregates'
import { addDays, lastWeekStarts, monthRange } from '@/lib/utils/date'
import type { AggregateRow } from '@/lib/utils/aggregates'

/** Number of weekly buckets shown in the dashboard trends chart. */
const TREND_WEEKS = 4

export interface DashboardStats {
  /** This month's sums (month bucket), in native currencies. */
  monthRows: AggregateRow[]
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
  stats: DashboardStats
}

export async function getDashboardDataAction(): Promise<ActionResult<DashboardData>> {
  noStore()
  try {
    const supabase = await createServerSupabase()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { success: false, error: 'Not authenticated' }

    const client = supabase
    const today = await getUserToday(user.id)
    const month = monthRange(today)
    const weekStarts = lastWeekStarts(today, TREND_WEEKS)
    const weeksTo = addDays(weekStarts[weekStarts.length - 1], 6)

    const [tRes, gRes, sRes, monthRows, weekRows] = await Promise.all([
      // Recent list only: totals come from the aggregates below.
      client.from('transactions')
        .select('*')
        .eq('user_id', user.id)
        .order('date', { ascending: false })
        .order('id', { ascending: false })
        .limit(10),

      client.from('goals')
        .select('*')
        .eq('user_id', user.id)
        .order('deadline', { ascending: true }),

      client.from('salaries')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false }),

      fetchAggregates(client, month.from, month.to, 'month'),
      fetchAggregates(client, weekStarts[0], weeksTo, 'week'),
    ])

    if (tRes.error) throw tRes.error
    if (gRes.error) throw gRes.error
    if (sRes.error) throw sRes.error

    const stats: DashboardStats = { monthRows, weekRows, weekStarts }

    return {
      success: true,
      data: {
        transactions: tRes.data,
        goals: gRes.data,
        salaries: sRes.data,
        stats
      }
    }
  } catch (err: unknown) {
    return { success: false, error: mapError(err, 'dashboard', 'Server error') }
  }
}
