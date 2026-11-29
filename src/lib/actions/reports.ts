'use server'

import { createServerSupabase } from '@/lib/db/server'
import { unstable_noStore as noStore } from 'next/cache'
import { parseOrError, yearSchema } from '@/lib/validation'
import { fetchAggregates, getUserToday } from '@/lib/db/aggregates'
import { addDays, monthRange } from '@/lib/utils/date'

export async function getReportsDataAction(rawYear: unknown) {
  noStore()
  const parsedYear = parseOrError(yearSchema, rawYear)
  if (!parsedYear.success) return { error: parsedYear.error }
  const year = parsedYear.data
  try {
    const supabase = await createServerSupabase()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { error: 'Not authenticated' }

    const startOfYear = `${year}-01-01`;
    const endOfYear = `${year}-12-31`;

    // Category trends compare a reference month with the one before it:
    // the current month for the current year, otherwise December of that year.
    const today = await getUserToday(user.id)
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
      data: {
        yearRows,
        trendRows,
        trendMonths: { current: refMonth.from, previous: prevMonth.from },
        goals: gRes.data || []
      }
    }
  } catch (err: unknown) {
    console.error('Reports fetch fail:', err)
    return { error: 'Failed to fetch report data' }
  }
}
