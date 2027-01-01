import 'server-only'
import { revalidatePath } from 'next/cache'
import { createServerSupabase } from '@/lib/db/server'
import { getCurrentUser } from '@/lib/db/auth'
import { getUserToday } from '@/lib/db/aggregates'
import { ActionResult, mapError } from '@/lib/actions/actionUtils'
import { dueDates, unpaidDueDates } from '@/lib/utils/recurring'
import type { Database } from '@/types/database'

/*
 * Creates the repeating transactions that became due. Called from
 * POST /api/recurring/run (not a Server Action: a pending action holds up
 * client navigation, and this runs right after the app opens).
 */

type ServerClient = Awaited<ReturnType<typeof createServerSupabase>>
type TransactionInsert = Database['public']['Tables']['transactions']['Insert']

function revalidateMoneyPages() {
  for (const path of ['/', '/transactions', '/dashboard', '/reports', '/wallets', '/goals', '/salaries']) revalidatePath(path)
}

export interface RecurringRunResult {
  /** Transactions created in this run */
  created: number
  /** The monthly plan limit stopped the run (it tries again next time) */
  limitReached: boolean
}

const isPlanLimitError = (error: { code?: string; message?: string } | null) =>
  !!error && error.code === '23514' && /plan limit/i.test(error.message ?? '')

/** Moves last_created_on forward only (a parallel run may already be further). */
async function markHandled(supabase: ServerClient, ruleId: string, date: string) {
  await supabase.from('recurring_transactions')
    .update({ last_created_on: date })
    .eq('id', ruleId)
    .or(`last_created_on.is.null,last_created_on.lt.${date}`)
}

/**
 * Creates every due transaction of the user's rules, dated on the day each
 * was due. Safe to run twice at once: UNIQUE (recurring_id, date) skips
 * duplicates and last_created_on only moves forward.
 */
export async function runDueRecurring(): Promise<ActionResult<RecurringRunResult>> {
  try {
    const supabase = await createServerSupabase()
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Not authenticated' }
    const today = await getUserToday()

    const { data: rules, error } = await supabase
      .from('recurring_transactions')
      .select('*')
      .eq('user_id', user.id)
      .eq('paused', false)
      .or(`last_created_on.is.null,last_created_on.lt.${today}`)
    if (error) throw error
    if (!rules || rules.length === 0) return { success: true, data: { created: 0, limitReached: false } }

    const walletIds = [...new Set(rules.flatMap(r => [r.wallet_id, r.to_wallet_id]).filter((id): id is string => !!id))]
    const salaryIds = rules.map(r => r.salary_id).filter((id): id is string => !!id)
    const [walletsRes, salariesRes, paymentsRes, salaryCategoryRes] = await Promise.all([
      walletIds.length ? supabase.from('wallets').select('id, archived_at').in('id', walletIds) : Promise.resolve({ data: [], error: null }),
      salaryIds.length ? supabase.from('salaries').select('id, base_salary, currency, wallet_id, pay_day').in('id', salaryIds) : Promise.resolve({ data: [], error: null }),
      salaryIds.length
        ? supabase.from('transactions').select('salary_id, date').eq('user_id', user.id).eq('type', 'Income').in('salary_id', salaryIds)
        : Promise.resolve({ data: [], error: null }),
      salaryIds.length
        ? supabase.from('categories').select('id').is('user_id', null).eq('kind', 'income').eq('name', 'Salary').maybeSingle()
        : Promise.resolve({ data: null, error: null }),
    ])
    for (const res of [walletsRes, salariesRes, paymentsRes, salaryCategoryRes]) if (res.error) throw res.error
    const archived = new Set((walletsRes.data ?? []).filter(w => w.archived_at !== null).map(w => w.id))
    const salaries = new Map((salariesRes.data ?? []).map(s => [s.id, s]))

    let created = 0
    for (const rule of rules) {
      let rows: TransactionInsert[] = []
      let dates: string[]
      if (rule.salary_id) {
        const salary = salaries.get(rule.salary_id)
        if (!salary?.pay_day || !salary.wallet_id || archived.has(salary.wallet_id) || !salaryCategoryRes.data) continue
        dates = dueDates({ ...rule, day_of_month: salary.pay_day }, today)
        const paid = (paymentsRes.data ?? []).filter(p => p.salary_id === salary.id).map(p => p.date)
        rows = unpaidDueDates(dates, paid).map(date => ({
          user_id: user.id, type: 'Income', category_id: salaryCategoryRes.data!.id, wallet_id: salary.wallet_id!,
          salary_id: salary.id, currency: salary.currency, amount: salary.base_salary, date, note: null, recurring_id: rule.id,
        }))
      } else {
        if (!rule.wallet_id || archived.has(rule.wallet_id) || (rule.to_wallet_id && archived.has(rule.to_wallet_id))) continue
        dates = dueDates({ ...rule, day_of_month: rule.day_of_month ?? 1 }, today)
        rows = dates.map(date => ({
          user_id: user.id, type: rule.type, category_id: rule.category_id!, wallet_id: rule.wallet_id!,
          to_wallet_id: rule.to_wallet_id, to_amount: rule.to_wallet_id ? rule.amount : null,
          currency: rule.currency!, amount: rule.amount!, date, note: rule.note, recurring_id: rule.id,
        }))
      }
      if (dates.length === 0) continue

      // One by one, oldest first: a plan limit stops here and the rest waits for the next run
      let handled: string | null = null
      for (const date of dates) {
        const row = rows.find(r => r.date === date)
        if (row) {
          const { data, error: insertError } = await supabase
            .from('transactions')
            .upsert(row, { onConflict: 'recurring_id,date', ignoreDuplicates: true })
            .select('id')
          if (isPlanLimitError(insertError)) {
            if (handled) await markHandled(supabase, rule.id, handled)
            if (created > 0) revalidateMoneyPages()
            return { success: true, data: { created, limitReached: true } }
          }
          if (insertError) throw insertError
          created += data?.length ?? 0
        }
        handled = date
      }
      if (handled) await markHandled(supabase, rule.id, handled)
    }

    if (created > 0) revalidateMoneyPages()
    return { success: true, data: { created, limitReached: false } }
  } catch (err: unknown) {
    return { success: false, error: mapError(err, 'recurring', 'Could not add repeating transactions') }
  }
}
