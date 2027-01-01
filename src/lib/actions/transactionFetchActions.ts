'use server'

import { getCurrentUser } from '@/lib/db/auth'
import { createServerSupabase } from '@/lib/db/server'
import { Database } from '@/types/database'
import { unstable_noStore as noStore } from 'next/cache'

import { ActionResult, mapError } from '@/lib/actions/actionUtils'
import { parseOrError, transactionCursorSchema } from '@/lib/validation'
import { getUserToday } from '@/lib/db/aggregates'
import { fetchPeriodTotals } from '@/lib/db/periods'
import { parsePeriod, type Period } from '@/lib/utils/periods'
import type { AggregateRow } from '@/lib/utils/aggregates'

type Transaction = Database['public']['Tables']['transactions']['Row']

/** Fixed on the server so a client cannot request huge pages. */
const PAGE_SIZE = 50

export type TransactionCursor = { date: string; id: string } | null

export interface TransactionPage {
  rows: Transaction[]
  /** Pass back to get the next page; null when there are no more rows. */
  nextCursor: TransactionCursor
}

/**
 * Keyset pagination ordered by (date DESC, id DESC): stable even when many
 * rows share a date, and inserts/deletes never shift later pages.
 */
export async function getTransactionsPageAction(rawCursor: unknown = null): Promise<ActionResult<TransactionPage>> {
  noStore()
  const parsed = parseOrError(transactionCursorSchema, rawCursor)
  if (!parsed.success) return parsed
  const cursor = parsed.data
  try {
    const supabase = await createServerSupabase()
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Not authenticated' }

    let query = supabase
      .from('transactions')
      .select('*')
      .eq('user_id', user.id)

    if (cursor) {
      // Values are validated as YYYY-MM-DD and uuid above, so they are safe in the filter string.
      query = query.or(`date.lt.${cursor.date},and(date.eq.${cursor.date},id.lt.${cursor.id})`)
    }

    // Fetch one extra row to know whether another page exists.
    const { data, error } = await query
      .order('date', { ascending: false })
      .order('id', { ascending: false })
      .limit(PAGE_SIZE + 1)

    if (error) throw error

    const rows = (data ?? []).slice(0, PAGE_SIZE)
    const last = rows[rows.length - 1]
    const nextCursor = (data ?? []).length > PAGE_SIZE && last ? { date: last.date, id: last.id } : null

    return { success: true, data: { rows, nextCursor } }
  } catch (err: unknown) {
    return { success: false, error: mapError(err, 'transactionFetchActions', 'Server error') }
  }
}

export interface TransactionsOverview {
  /** The chosen period's sums (month buckets), in native currencies. */
  periodRows: AggregateRow[]
  period: Period
  /** e.g. 'JANUARY 2027', '2027', 'ALL TIME' */
  periodLabel: string
  /** Exact number of transactions the user has (all time). */
  totalCount: number
}

/** Stat cards for the transactions page, computed on the server over all rows. */
export async function getTransactionsOverviewAction(rawPeriod: unknown = 'month'): Promise<ActionResult<TransactionsOverview>> {
  noStore()
  try {
    const supabase = await createServerSupabase()
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Not authenticated' }

    const period = parsePeriod(rawPeriod)
    const today = await getUserToday()
    const [totals, countRes] = await Promise.all([
      fetchPeriodTotals(supabase, user.id, period, today),
      supabase.from('transactions').select('id', { count: 'exact', head: true }).eq('user_id', user.id),
    ])
    if (countRes.error) throw countRes.error

    return { success: true, data: { periodRows: totals.rows, period, periodLabel: totals.label, totalCount: countRes.count ?? 0 } }
  } catch (err: unknown) {
    return { success: false, error: mapError(err, 'transactionFetchActions', 'Server error') }
  }
}
