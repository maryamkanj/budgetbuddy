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
import { sumMoney, type Currency } from '@/lib/utils/money'

type ServerClient = Awaited<ReturnType<typeof createServerSupabase>>

/** Rows per request (Supabase returns at most 1000) and a cap so one report cannot run unbounded. */
const CHUNK = 1000
const MAX_ROWS = 50_000

/**
 * Spending per wallet over a date range, summed in each wallet's own currency.
 * Reads only wallet_id and amount; the aggregates RPC has no wallet column.
 */
async function fetchWalletSpending(supabase: ServerClient, userId: string, from: string, to: string): Promise<WalletSpendingRow[]> {
  const amounts = new Map<string, number[]>()
  for (let start = 0; start < MAX_ROWS; start += CHUNK) {
    const { data, error } = await supabase
      .from('transactions')
      .select('wallet_id, amount')
      .eq('user_id', userId)
      .eq('type', 'Spending')
      .gte('date', from)
      .lte('date', to)
      .order('id')
      .range(start, start + CHUNK - 1)
    if (error) throw error
    for (const t of data ?? []) {
      const list = amounts.get(t.wallet_id) ?? []
      list.push(Number(t.amount))
      amounts.set(t.wallet_id, list)
    }
    if (!data || data.length < CHUNK) break
  }
  if (amounts.size === 0) return []

  const { data: wallets, error } = await supabase
    .from('wallets').select('id, name, currency').eq('user_id', userId).in('id', [...amounts.keys()])
  if (error) throw error
  return (wallets ?? []).map(w => ({ name: w.name, currency: w.currency, total: sumMoney(amounts.get(w.id) ?? []) }))
}

export interface WalletSpendingRow {
  name: string
  currency: Currency
  /** Native sum in the wallet's currency */
  total: number
}

export interface ReportsData {
  /** Monthly sums for the whole year, in native currencies. */
  yearRows: AggregateRow[]
  /** Monthly sums for the reference month and the one before it. */
  trendRows: AggregateRow[]
  trendMonths: { current: string; previous: string }
  /** Spending per wallet over the year */
  walletSpending: WalletSpendingRow[]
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

    const [yearRows, trendRows, walletSpending, gRes] = await Promise.all([
      fetchAggregates(supabase, startOfYear, endOfYear, 'month'),
      fetchAggregates(supabase, prevMonth.from, refMonth.to, 'month'),
      fetchWalletSpending(supabase, user.id, startOfYear, endOfYear),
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
        walletSpending,
        goals: gRes.data || []
      }
    }
  } catch (err: unknown) {
    return { success: false, error: mapError(err, 'reports', 'Failed to fetch report data') }
  }
}
