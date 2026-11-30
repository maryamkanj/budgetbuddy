'use server'

import { createServerSupabase } from '@/lib/db/server'
import { Database } from '@/types/database'
import { unstable_noStore as noStore } from 'next/cache'

import { ActionResult, mapError } from '@/lib/actions/actionUtils'
import { parseOrError, transactionCursorSchema } from '@/lib/validation'
import { fetchAggregates, getUserToday } from '@/lib/db/aggregates'
import { monthRange } from '@/lib/utils/date'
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
    const { data: { user } } = await supabase.auth.getUser()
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
    console.error('Transactions fetch fail:', err)
    return { success: false, error: mapError(err, 'transactionFetchActions', 'Server error') }
  }
}

/** Supabase returns at most 1000 rows per request, so the export reads in chunks. */
const EXPORT_CHUNK = 1000
/** Safety cap so one export cannot run unbounded. */
const EXPORT_MAX_ROWS = 50_000

/** Every transaction of the current user (newest first), for the CSV export in settings. */
export async function getAllTransactionsForExportAction(): Promise<ActionResult<Transaction[]>> {
  noStore()
  try {
    const supabase = await createServerSupabase()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { success: false, error: 'Not authenticated' }

    const rows: Transaction[] = []
    for (let from = 0; from < EXPORT_MAX_ROWS; from += EXPORT_CHUNK) {
      const { data, error } = await supabase
        .from('transactions')
        .select('*')
        .eq('user_id', user.id)
        .order('date', { ascending: false })
        .order('id', { ascending: false })
        .range(from, from + EXPORT_CHUNK - 1)
      if (error) throw error
      rows.push(...(data ?? []))
      if (!data || data.length < EXPORT_CHUNK) break
    }

    return { success: true, data: rows }
  } catch (err: unknown) {
    console.error('Transactions export fail:', err)
    return { success: false, error: mapError(err, 'transactionFetchActions', 'Server error') }
  }
}

export interface TransactionsOverview {
  /** This month's sums (month bucket), in native currencies. */
  monthRows: AggregateRow[]
  /** Exact number of transactions the user has (all time). */
  totalCount: number
}

/** Stat cards for the transactions page, computed on the server over all rows. */
export async function getTransactionsOverviewAction(): Promise<ActionResult<TransactionsOverview>> {
  noStore()
  try {
    const supabase = await createServerSupabase()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { success: false, error: 'Not authenticated' }

    const month = monthRange(await getUserToday(user.id))
    const [monthRows, countRes] = await Promise.all([
      fetchAggregates(supabase, month.from, month.to, 'month'),
      supabase.from('transactions').select('id', { count: 'exact', head: true }).eq('user_id', user.id),
    ])
    if (countRes.error) throw countRes.error

    return { success: true, data: { monthRows, totalCount: countRes.count ?? 0 } }
  } catch (err: unknown) {
    console.error('Transactions overview fail:', err)
    return { success: false, error: mapError(err, 'transactionFetchActions', 'Server error') }
  }
}
