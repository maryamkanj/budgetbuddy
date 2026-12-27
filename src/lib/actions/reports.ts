'use server'

import { getCurrentUser } from '@/lib/db/auth'
import { createServerSupabase } from '@/lib/db/server'
import { unstable_noStore as noStore } from 'next/cache'
import { parseOrError, yearSchema } from '@/lib/validation'
import { fetchAggregates, getUserToday } from '@/lib/db/aggregates'
import { addDays, monthRange } from '@/lib/utils/date'
import { ActionResult, mapError } from '@/lib/actions/actionUtils'
import type { AggregateRow } from '@/lib/utils/aggregates'
import type { Database } from '@/types/database'

export interface ReportsData {
  /** Monthly sums for the whole year, in native currencies. */
  yearRows: AggregateRow[]
  /** Monthly sums for the reference month and the one before it. */
  trendRows: AggregateRow[]
  trendMonths: { current: string; previous: string }
  goals: Database['public']['Tables']['goals']['Row'][]
}

export async function getReportsDataAction(rawYear: unknown): Promise<ActionResult<ReportsData>> {
  noStore()
  const parsedYear = parseOrError(yearSchema, rawYear)
  if (!parsedYear.success) return parsedYear
  const year = parsedYear.data
  try {
    const supabase = await createServerSupabase()
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Not authenticated' }

    const startOfYear = `${year}-01-01`;
    const endOfYear = `${year}-12-31`;

    // Category trends compare a reference month with the one before it:
    // the current month for the current year, otherwise December of that year.
    const today = await getUserToday()
    const refMonth = monthRange(today.startsWith(`${year}-`) ? today : `${year}-12-01`)
    const prevMonth = monthRange(addDays(refMonth.from, -1))

    const [yearRows, trendRows, gRes] = await Promise.all([
      fetchAggregates(supabase, startOfYear, endOfYear, 'month'),
      fetchAggregates(supabase, prevMonth.from, refMonth.to, 'month'),
      supabase.from('goals')
        .select('*')
        .eq('user_id', user.id)
    ])

    if (gRes.error) throw gRes.error

    return {
      success: true,
      data: {
        yearRows,
        trendRows,
        trendMonths: { current: refMonth.from, previous: prevMonth.from },
        goals: gRes.data || []
      }
    }
  } catch (err: unknown) {
    return { success: false, error: mapError(err, 'reports', 'Failed to fetch report data') }
  }
}
