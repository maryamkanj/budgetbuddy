'use server'

import { getCurrentUser } from '@/lib/db/auth'
import { createServerSupabase } from '@/lib/db/server'
import { Database } from '@/types/database'
import { unstable_noStore as noStore } from 'next/cache'

import { ActionResult, mapError } from '@/lib/actions/actionUtils'
import { sumMoney } from '@/lib/utils/money'
import { parseOrError, transactionCursorSchema } from '@/lib/validation'
import { getUserToday } from '@/lib/db/aggregates'
import { fetchPeriodTotals } from '@/lib/db/periods'
import { parsePeriod, type Period } from '@/lib/utils/periods'
import { savingSign, type AggregateRow } from '@/lib/utils/aggregates'
import { escapeLike, parseTransactionFilters, type TransactionFilters } from '@/lib/utils/transactionFilters'

type Transaction = Database['public']['Tables']['transactions']['Row']
type ServerClient = Awaited<ReturnType<typeof createServerSupabase>>

/**
 * The user's transactions matching the filters. orGroups: extra OR conditions
 * (PostgREST syntax) that must all hold; combined into one `or` param.
 * Ids and dates are validated by parseTransactionFilters, so they are safe in
 * the filter strings.
 */
function filteredQuery<Q extends string>(supabase: ServerClient, userId: string, columns: Q, filters: TransactionFilters, orGroups: string[] = [], count?: 'exact') {
  let query = supabase.from('transactions').select(columns, count ? { count } : undefined).eq('user_id', userId)
  if (filters.from) query = query.gte('date', filters.from)
  if (filters.to) query = query.lte('date', filters.to)
  if (filters.type) query = query.eq('type', filters.type)
  if (filters.category) query = query.eq('category_id', filters.category)
  if (filters.q) query = query.ilike('note', `%${escapeLike(filters.q)}%`)
  const groups = [...(filters.wallet ? [`wallet_id.eq.${filters.wallet},to_wallet_id.eq.${filters.wallet}`] : []), ...orGroups]
  if (groups.length === 1) query = query.or(groups[0])
  else if (groups.length > 1) query = query.or(`and(${groups.map(g => `or(${g})`).join(',')})`)
  return query
}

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
export async function getTransactionsPageAction(rawCursor: unknown = null, rawFilters: unknown = null): Promise<ActionResult<TransactionPage>> {
  noStore()
  const parsed = parseOrError(transactionCursorSchema, rawCursor)
  if (!parsed.success) return parsed
  const cursor = parsed.data
  const filters = parseTransactionFilters(rawFilters as Record<string, unknown> | null)
  try {
    const supabase = await createServerSupabase()
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Not authenticated' }

    // Cursor values are validated as YYYY-MM-DD and uuid above, so they are safe in the filter string.
    const cursorGroup = cursor ? [`date.lt.${cursor.date},and(date.eq.${cursor.date},id.lt.${cursor.id})`] : []
    const query = filteredQuery(supabase, user.id, '*', filters, cursorGroup)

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

const SUM_CHUNK = 1000
const SUM_MAX_ROWS = 50000

export interface FilteredSummary {
  /** Exact number of matching transactions */
  count: number
  /** Sums per type and currency over every matching row (bucket_start and category_label unused). */
  rows: AggregateRow[]
}

/** How many transactions match the filters and their totals (all rows, not just loaded pages). */
export async function getFilteredSummaryAction(rawFilters: unknown): Promise<ActionResult<FilteredSummary>> {
  noStore()
  const filters = parseTransactionFilters(rawFilters as Record<string, unknown> | null)
  try {
    const supabase = await createServerSupabase()
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Not authenticated' }

    // Wallet kinds decide whether a transfer counts as saved (same rule as the aggregates RPC)
    const { data: walletRows, error: walletsError } = await supabase.from('wallets').select('id, kind').eq('user_id', user.id)
    if (walletsError) throw walletsError
    const kinds = new Map((walletRows ?? []).map(w => [w.id, w.kind]))

    const sums = new Map<string, { type: AggregateRow['type']; currency: AggregateRow['currency']; saving_sign: number | null; amounts: number[] }>()
    let count = 0
    for (let start = 0; start < SUM_MAX_ROWS; start += SUM_CHUNK) {
      const { data, error, count: total } = await filteredQuery(supabase, user.id, 'type, currency, amount, wallet_id, to_wallet_id', filters, [], start === 0 ? 'exact' : undefined)
        .order('id')
        .range(start, start + SUM_CHUNK - 1)
      if (error) throw error
      if (start === 0) count = total ?? 0
      for (const t of data ?? []) {
        const sign = t.type === 'Saving' ? savingSign(kinds.get(t.wallet_id), t.to_wallet_id ? kinds.get(t.to_wallet_id) : null) : null
        const key = `${t.type}|${t.currency}|${sign}`
        const entry = sums.get(key) ?? { type: t.type, currency: t.currency, saving_sign: sign, amounts: [] }
        entry.amounts.push(Number(t.amount))
        sums.set(key, entry)
      }
      if (!data || data.length < SUM_CHUNK) break
    }

    const rows: AggregateRow[] = [...sums.values()].map(s => ({
      bucket_start: '',
      category_label: '',
      type: s.type,
      currency: s.currency,
      saving_sign: s.saving_sign,
      total: sumMoney(s.amounts),
      tx_count: s.amounts.length,
    }))
    return { success: true, data: { count, rows } }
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
