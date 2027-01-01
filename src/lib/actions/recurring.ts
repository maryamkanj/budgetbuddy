'use server'

import { revalidatePath, unstable_noStore as noStore } from 'next/cache'
import { createServerSupabase } from '@/lib/db/server'
import { getCurrentUser } from '@/lib/db/auth'
import { getUserToday } from '@/lib/db/aggregates'
import { getAuthenticatedUser, enforcePlanLimit, ActionResult, mapError } from '@/lib/actions/actionUtils'
import { parseOrError, uuidSchema, transactionCreateSchema, isoDateSchema } from '@/lib/validation'
import { resumedLastCreatedOn } from '@/lib/utils/recurring'
import type { Database } from '@/types/database'
import { z } from 'zod'

type TransactionRow = Database['public']['Tables']['transactions']['Row']
export type RecurringRule = Database['public']['Tables']['recurring_transactions']['Row']

function revalidateMoneyPages() {
  for (const path of ['/', '/transactions', '/dashboard', '/reports', '/wallets', '/goals', '/salaries']) revalidatePath(path)
}

const untilSchema = isoDateSchema.nullable()

/**
 * Adds a transaction and a monthly rule that repeats it on the same day of
 * the month (from the next month on), optionally until `until`.
 */
export async function createRepeatingTransactionAction(input: unknown, rawUntil: unknown = null): Promise<ActionResult<TransactionRow>> {
  const parsed = parseOrError(transactionCreateSchema, input)
  if (!parsed.success) return parsed
  const until = parseOrError(untilSchema, rawUntil)
  if (!until.success) return until
  const tx = parsed.data
  if (until.data && until.data < tx.date) return { success: false, error: 'The end date must be after the first date' }
  if (tx.salary_id) return { success: false, error: 'Use "Record automatically on pay day" on the salary instead' }

  const supabase = await createServerSupabase()
  const { user, tier } = await getAuthenticatedUser()
  if (!user || !tier) return { success: false, error: 'Not authenticated' }
  const limitError = await enforcePlanLimit(supabase, user.id, tier, 'transactions')
  if (limitError) return limitError

  // The rule needs a wallet; without one, the DB picks the default for the currency (see 006)
  let walletId = tx.wallet_id
  if (!walletId) {
    const { data, error } = await supabase.rpc('default_wallet_id' as never, { p_user: user.id, p_currency: tx.currency, p_savings: false } as never)
    if (error || !data) return { success: false, error: 'Choose a wallet for a repeating transaction' }
    walletId = data as unknown as string
  }
  if (tx.type === 'Saving') {
    if (!tx.to_wallet_id) return { success: false, error: 'Choose the wallet the money goes to' }
    const { data: wallets } = await supabase.from('wallets').select('id, currency').in('id', [walletId, tx.to_wallet_id])
    if (new Set((wallets ?? []).map(w => w.currency)).size !== 1) {
      return { success: false, error: 'A repeating saving needs two wallets in the same currency' }
    }
  }

  const { data: rule, error: ruleError } = await supabase
    .from('recurring_transactions')
    .insert({
      user_id: user.id,
      type: tx.type,
      wallet_id: walletId,
      to_wallet_id: tx.type === 'Saving' ? tx.to_wallet_id : null,
      category_id: tx.category_id,
      amount: tx.amount,
      currency: tx.currency,
      day_of_month: Number(tx.date.slice(8, 10)),
      note: tx.note ?? null,
      start_date: tx.date,
      end_date: until.data,
      last_created_on: tx.date,
    })
    .select()
    .single()
  if (ruleError || !rule) return { success: false, error: mapError(ruleError, 'recurring') }

  const { data: created, error } = await supabase
    .from('transactions')
    .insert({ ...tx, wallet_id: walletId, user_id: user.id, recurring_id: rule.id })
    .select()
    .single()
  if (error || !created) {
    await supabase.from('recurring_transactions').delete().eq('id', rule.id)
    return { success: false, error: mapError(error, 'transactions') }
  }
  revalidateMoneyPages()
  return { success: true, data: created }
}

export interface RecurringListItem extends RecurringRule {
  /** Salary rules: the salary's name */
  salary_name: string | null
}

/** The user's rules, salary rules first, then by day of the month. */
export async function listRecurringAction(): Promise<ActionResult<RecurringListItem[]>> {
  noStore()
  const supabase = await createServerSupabase()
  const user = await getCurrentUser()
  if (!user) return { success: false, error: 'Not authenticated' }
  const [rulesRes, salariesRes] = await Promise.all([
    supabase.from('recurring_transactions').select('*').eq('user_id', user.id).order('created_at'),
    supabase.from('salaries').select('id, salary_name').eq('user_id', user.id),
  ])
  if (rulesRes.error) return { success: false, error: mapError(rulesRes.error, 'recurring') }
  const names = new Map((salariesRes.data ?? []).map(s => [s.id, s.salary_name]))
  const items = (rulesRes.data ?? []).map(r => ({ ...r, salary_name: r.salary_id ? names.get(r.salary_id) ?? 'Salary' : null }))
  items.sort((a, b) => Number(!a.salary_id) - Number(!b.salary_id) || (a.day_of_month ?? 0) - (b.day_of_month ?? 0))
  return { success: true, data: items }
}

/** Pause or resume a rule. Resuming does not create the months missed while paused. */
export async function setRecurringPausedAction(rawId: unknown, rawPaused: unknown): Promise<ActionResult<null>> {
  const id = parseOrError(uuidSchema, rawId)
  if (!id.success) return id
  const paused = parseOrError(z.boolean(), rawPaused)
  if (!paused.success) return paused
  const supabase = await createServerSupabase()
  const user = await getCurrentUser()
  if (!user) return { success: false, error: 'Not authenticated' }

  const { data: rule } = await supabase.from('recurring_transactions').select('last_created_on').eq('id', id.data).eq('user_id', user.id).maybeSingle()
  if (!rule) return { success: false, error: 'Repeating transaction not found' }
  const update = paused.data
    ? { paused: true }
    : { paused: false, last_created_on: resumedLastCreatedOn(rule.last_created_on, await getUserToday()) }
  const { error } = await supabase.from('recurring_transactions').update(update).eq('id', id.data).eq('user_id', user.id)
  if (error) return { success: false, error: mapError(error, 'recurring') }
  revalidatePath('/transactions')
  revalidatePath('/salaries')
  return { success: true, data: null }
}

/** Deletes a rule. The transactions it already created stay. */
export async function deleteRecurringAction(rawId: unknown): Promise<ActionResult<null>> {
  const id = parseOrError(uuidSchema, rawId)
  if (!id.success) return id
  const supabase = await createServerSupabase()
  const user = await getCurrentUser()
  if (!user) return { success: false, error: 'Not authenticated' }
  const { data, error } = await supabase.from('recurring_transactions').delete().eq('id', id.data).eq('user_id', user.id).select('id')
  if (error) return { success: false, error: mapError(error, 'recurring') }
  if (!data || data.length === 0) return { success: false, error: 'Repeating transaction not found' }
  revalidatePath('/transactions')
  revalidatePath('/salaries')
  return { success: true, data: null }
}

/** Turns "record this salary automatically on its pay day" on or off. */
export async function setSalaryAutoPayAction(rawSalaryId: unknown, rawEnabled: unknown): Promise<ActionResult<null>> {
  const salaryId = parseOrError(uuidSchema, rawSalaryId)
  if (!salaryId.success) return salaryId
  const enabled = parseOrError(z.boolean(), rawEnabled)
  if (!enabled.success) return enabled
  const supabase = await createServerSupabase()
  const user = await getCurrentUser()
  if (!user) return { success: false, error: 'Not authenticated' }

  const { data: salary } = await supabase.from('salaries').select('id, pay_day').eq('id', salaryId.data).eq('user_id', user.id).maybeSingle()
  if (!salary) return { success: false, error: 'Salary not found' }

  if (!enabled.data) {
    const { error } = await supabase.from('recurring_transactions').delete().eq('salary_id', salary.id).eq('user_id', user.id)
    if (error) return { success: false, error: mapError(error, 'recurring') }
  } else {
    if (!salary.pay_day) return { success: false, error: 'Set the usual pay day on the salary first' }
    const { data: existing } = await supabase.from('recurring_transactions').select('id').eq('salary_id', salary.id).maybeSingle()
    if (!existing) {
      // From today: past pay days are not recorded (only today's, if it is the pay day)
      const { error } = await supabase.from('recurring_transactions')
        .insert({ user_id: user.id, type: 'Income', salary_id: salary.id, start_date: await getUserToday() })
      if (error && error.code !== '23505') return { success: false, error: mapError(error, 'recurring') }
    }
  }
  revalidatePath('/salaries')
  revalidatePath(`/salaries/${salary.id}`)
  return { success: true, data: null }
}
