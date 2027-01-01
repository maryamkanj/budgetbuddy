'use server'

import { getCurrentUser } from '@/lib/db/auth'
import { createServerSupabase } from '@/lib/db/server';
import { Database } from '@/types/database'
import { revalidatePath, unstable_noStore as noStore } from 'next/cache'
import { getAuthenticatedUser, enforcePlanLimit, ActionResult, mapError } from '@/lib/actions/actionUtils'
import {
  parseOrError, uuidSchema, salaryCreateSchema, salaryUpdateSchema, salaryPaymentSchema,
  allocationCreateSchema, allocationUpdateSchema
} from '@/lib/validation'
import type { SubscriptionTier } from '@/lib/config/plans'
import { getUserToday } from '@/lib/db/aggregates'
import {
  isDisposableSalaryWallet, isFutureDate, latestPayment, uniqueWalletName,
  type SalaryDeleteResult, type SalaryPayment, type WalletFlow,
} from '@/lib/utils/salaryPay'
import { fetchWalletsWithBalances } from '@/lib/db/wallets'
import type { WalletWithBalance } from '@/lib/utils/wallets'
import { allocationAmount, fitsWithinSalary, remainingPercentage } from '@/lib/utils/allocations'
import { fetchBudgets } from '@/lib/db/budgets'
import type { Budget } from '@/lib/utils/budgets'

type ServerClient = Awaited<ReturnType<typeof createServerSupabase>>
type AllocationRow = Database['public']['Tables']['salary_allocations']['Row']

/** Re-derive allocated_amount for every allocation of a salary (after base_salary/currency changes). */
async function recomputeAllocationAmounts(supabase: ServerClient, salary: { id: string; base_salary: number; currency: string }) {
  const { data: allocations, error } = await supabase
    .from('salary_allocations')
    .select('id, percentage, allocated_amount')
    .eq('salary_id', salary.id)
  if (error) throw error
  for (const a of (allocations ?? []) as Pick<AllocationRow, 'id' | 'percentage' | 'allocated_amount'>[]) {
    const amount = allocationAmount(salary.base_salary, a.percentage, salary.currency)
    if (amount === Number(a.allocated_amount)) continue
    const { error: updateError } = await supabase.from('salary_allocations').update({ allocated_amount: amount }).eq('id', a.id)
    if (updateError) throw updateError
  }
}

const overAllocatedError = (allocations: Pick<AllocationRow, 'id' | 'percentage'>[], excludeId?: string) =>
  ({ success: false as const, error: `Total allocation cannot exceed 100% (${remainingPercentage(allocations, excludeId)}% left)` })

type SalaryRow = Database['public']['Tables']['salaries']['Row']
type TransactionRow = Database['public']['Tables']['transactions']['Row']

function revalidateSalaryPages(salaryId?: string) {
  revalidatePath('/')
  revalidatePath('/dashboard')
  revalidatePath('/salaries')
  revalidatePath('/wallets')
  revalidatePath('/transactions')
  revalidatePath('/goals')
  if (salaryId) revalidatePath(`/salaries/${salaryId}`)
}

/** The system "Salary" income category (seeded by 006_wallets.sql). */
async function salaryCategoryId(supabase: ServerClient): Promise<string> {
  const { data, error } = await supabase
    .from('categories')
    .select('id')
    .is('user_id', null)
    .eq('kind', 'income')
    .eq('name', 'Salary')
    .single()
  if (error || !data) throw error ?? new Error('Salary category missing')
  return data.id
}

/** Creates a salary wallet named after the salary (checks the plan's wallet limit first). */
async function createSalaryWallet(
  supabase: ServerClient,
  userId: string,
  tier: SubscriptionTier,
  salaryName: string,
  currency: 'USD' | 'LBP'
): Promise<{ success: true; id: string } | { success: false; error: string }> {
  const limitError = await enforcePlanLimit(supabase, userId, tier, 'wallets')
  if (limitError) {
    return { success: false, error: `${limitError.error} Or choose an existing wallet under "Paid into".` }
  }
  const { data: active, error: listError } = await supabase
    .from('wallets').select('name').eq('user_id', userId).is('archived_at', null)
  if (listError) return { success: false, error: mapError(listError, 'salaries') }
  const { data, error } = await supabase
    .from('wallets')
    .insert({ user_id: userId, name: uniqueWalletName(salaryName, (active ?? []).map((w) => w.name)), kind: 'salary', currency })
    .select('id')
    .single()
  if (error || !data) return { success: false, error: mapError(error, 'salaries') }
  return { success: true, id: data.id }
}

/** Inserts one Income row for a salary (the DB trigger re-checks wallet and salary ownership). */
async function insertSalaryPayment(
  supabase: ServerClient,
  userId: string,
  salary: Pick<SalaryRow, 'id' | 'currency' | 'wallet_id'>,
  payment: { date: string; amount: number; note?: string | null }
) {
  return supabase
    .from('transactions')
    .insert({
      user_id: userId,
      type: 'Income',
      category_id: await salaryCategoryId(supabase),
      wallet_id: salary.wallet_id ?? undefined,
      salary_id: salary.id,
      currency: salary.currency,
      amount: payment.amount,
      date: payment.date,
      note: payment.note ?? null,
    })
    .select()
    .single()
}

export interface CreatedSalary {
  salary: SalaryRow
  /** Set when the salary was saved but the first payment could not be recorded */
  paymentWarning: string | null
}

export async function createSalaryAction(input: unknown): Promise<ActionResult<CreatedSalary>> {
  const parsed = parseOrError(salaryCreateSchema, input)
  if (!parsed.success) return parsed
  const { wallet_id, first_payment, ...fields } = parsed.data
  const supabase = await createServerSupabase()
  const { user, tier } = await getAuthenticatedUser()
  if (!user || !tier) return { success: false, error: 'Not authenticated' }

  if (first_payment && isFutureDate(first_payment.date, await getUserToday())) {
    return { success: false, error: 'The payment date cannot be in the future' }
  }
  const limitError = await enforcePlanLimit(supabase, user.id, tier, 'salaries')
  if (limitError) return limitError
  if (first_payment) {
    const txLimit = await enforcePlanLimit(supabase, user.id, tier, 'transactions')
    if (txLimit) return txLimit
  }

  let walletId = wallet_id
  let createdWallet = false
  if (!walletId) {
    const wallet = await createSalaryWallet(supabase, user.id, tier, fields.salary_name, fields.currency)
    if (!wallet.success) return wallet
    walletId = wallet.id
    createdWallet = true
  }

  const { data: created, error } = await supabase
    .from('salaries')
    .insert({ ...fields, wallet_id: walletId, user_id: user.id })
    .select()
    .single()

  if (error || !created) {
    // Do not leave an unused wallet behind
    if (createdWallet) await supabase.from('wallets').delete().eq('id', walletId).eq('user_id', user.id)
    return { success: false, error: mapError(error, 'salaries') }
  }

  let paymentWarning: string | null = null
  if (first_payment) {
    try {
      const { error: payError } = await insertSalaryPayment(supabase, user.id, created, first_payment)
      if (payError) paymentWarning = mapError(payError, 'salaries')
    } catch (err) {
      paymentWarning = mapError(err, 'salaries')
    }
  }

  revalidateSalaryPages(created.id)
  return { success: true, data: { salary: created, paymentWarning } }
}

export async function updateSalaryAction(id: unknown, input: unknown): Promise<ActionResult<SalaryRow>> {
  const parsedId = parseOrError(uuidSchema, id)
  if (!parsedId.success) return parsedId
  const parsed = parseOrError(salaryUpdateSchema, input)
  if (!parsed.success) return parsed
  const supabase = await createServerSupabase()
  const user = await getCurrentUser()
  if (!user) return { success: false, error: 'Not authenticated' }
  // Past payments are their own Income rows: changing the usual amount never touches them.
  const { data: updated, error } = await (supabase
    .from('salaries')
    .update(parsed.data)
    .eq('id', parsedId.data)
    .eq('user_id', user.id)
    .select()
    .single())

  if (error) return { success: false, error: mapError(error, 'salaries') }
  if (!updated) return { success: false, error: 'Failed to update salary' }
  if (parsed.data.base_salary !== undefined || parsed.data.currency !== undefined) {
    try {
      await recomputeAllocationAmounts(supabase, updated)
    } catch (err) {
      return { success: false, error: mapError(err, 'salaries', 'Salary updated, but allocations could not be recalculated') }
    }
  }
  revalidateSalaryPages(updated.id)
  return { success: true, data: updated }
}

/**
 * Records one payday: an Income transaction in the salary's wallet with the
 * date received and the real amount. A salary without a wallet (e.g. after its
 * currency changed) gets a new salary wallet first.
 */
export async function recordSalaryPaymentAction(salaryId: unknown, input: unknown): Promise<ActionResult<TransactionRow>> {
  const parsedId = parseOrError(uuidSchema, salaryId)
  if (!parsedId.success) return parsedId
  const parsed = parseOrError(salaryPaymentSchema, input)
  if (!parsed.success) return parsed
  const supabase = await createServerSupabase()
  const { user, tier } = await getAuthenticatedUser()
  if (!user || !tier) return { success: false, error: 'Not authenticated' }
  if (isFutureDate(parsed.data.date, await getUserToday())) {
    return { success: false, error: 'The payment date cannot be in the future' }
  }

  const { data: salary } = await supabase
    .from('salaries')
    .select('id, currency, wallet_id, salary_name')
    .eq('id', parsedId.data)
    .eq('user_id', user.id)
    .maybeSingle()
  if (!salary) return { success: false, error: 'Salary not found' }

  const limitError = await enforcePlanLimit(supabase, user.id, tier, 'transactions')
  if (limitError) return limitError

  if (!salary.wallet_id) {
    const wallet = await createSalaryWallet(supabase, user.id, tier, salary.salary_name ?? 'Salary', salary.currency)
    if (!wallet.success) return wallet
    const { error: linkError } = await supabase.from('salaries').update({ wallet_id: wallet.id }).eq('id', salary.id)
    if (linkError) return { success: false, error: mapError(linkError, 'salaries') }
    salary.wallet_id = wallet.id
  }

  try {
    const { data, error } = await insertSalaryPayment(supabase, user.id, salary, parsed.data)
    if (error || !data) return { success: false, error: mapError(error, 'salaries') }
    revalidateSalaryPages(salary.id)
    return { success: true, data }
  } catch (err) {
    return { success: false, error: mapError(err, 'salaries') }
  }
}

/** Corrects the date or amount of a recorded payment (same rules as recording one). */
export async function updateSalaryPaymentAction(transactionId: unknown, input: unknown): Promise<ActionResult<TransactionRow>> {
  const parsedId = parseOrError(uuidSchema, transactionId)
  if (!parsedId.success) return parsedId
  const parsed = parseOrError(salaryPaymentSchema, input)
  if (!parsed.success) return parsed
  const supabase = await createServerSupabase()
  const user = await getCurrentUser()
  if (!user) return { success: false, error: 'Not authenticated' }
  if (isFutureDate(parsed.data.date, await getUserToday())) {
    return { success: false, error: 'The payment date cannot be in the future' }
  }

  const { data, error } = await supabase
    .from('transactions')
    .update({ date: parsed.data.date, amount: parsed.data.amount, ...(parsed.data.note !== undefined ? { note: parsed.data.note } : {}) })
    .eq('id', parsedId.data)
    .eq('user_id', user.id)
    .eq('type', 'Income')
    .not('salary_id', 'is', null)
    .select()
    .maybeSingle()
  if (error) return { success: false, error: mapError(error, 'salaries') }
  if (!data) return { success: false, error: 'Payment not found' }
  revalidateSalaryPages(data.salary_id ?? undefined)
  return { success: true, data }
}

/** Removes a recorded payment (the wallet balance drops by its amount). */
export async function deleteSalaryPaymentAction(transactionId: unknown): Promise<ActionResult<null>> {
  const parsedId = parseOrError(uuidSchema, transactionId)
  if (!parsedId.success) return parsedId
  const supabase = await createServerSupabase()
  const user = await getCurrentUser()
  if (!user) return { success: false, error: 'Not authenticated' }
  const { data, error } = await supabase
    .from('transactions')
    .delete()
    .eq('id', parsedId.data)
    .eq('user_id', user.id)
    .eq('type', 'Income')
    .not('salary_id', 'is', null)
    .select('salary_id')
    .maybeSingle()
  if (error) return { success: false, error: mapError(error, 'salaries') }
  if (!data) return { success: false, error: 'Payment not found' }
  revalidateSalaryPages(data.salary_id ?? undefined)
  return { success: true, data: null }
}

/**
 * Deletes a salary (allocations and its auto-pay rule go with it; payments stay
 * as plain income). Its wallet is deleted too when that loses nothing, see
 * isDisposableSalaryWallet; otherwise it stays with its money and history.
 */
export async function deleteSalaryAction(id: unknown): Promise<ActionResult<SalaryDeleteResult>> {
  const parsedId = parseOrError(uuidSchema, id)
  if (!parsedId.success) return parsedId
  const supabase = await createServerSupabase()
  const user = await getCurrentUser()
  if (!user) return { success: false, error: 'Not authenticated' }

  const { data: salary, error } = await supabase
    .from('salaries')
    .delete()
    .eq('id', parsedId.data)
    .eq('user_id', user.id)
    .select('id, wallet_id')
    .maybeSingle()
  if (error) return { success: false, error: mapError(error, 'salaries') }
  if (!salary) return { success: false, error: 'Salary not found' }

  const wallet = salary.wallet_id ? await removeWalletIfUnused(supabase, user.id, salary.wallet_id) : null
  revalidateSalaryPages()
  return { success: true, data: { wallet } }
}

/** After the salary is gone: delete its wallet when nothing would be lost. Never fails the salary delete. */
async function removeWalletIfUnused(
  supabase: ServerClient,
  userId: string,
  walletId: string
): Promise<SalaryDeleteResult['wallet']> {
  const [walletRes, txRes, salaryRes, goalRes, ruleRes] = await Promise.all([
    supabase.from('wallets').select('name, kind, opening_balance').eq('id', walletId).eq('user_id', userId).maybeSingle(),
    supabase.from('transactions').select('id', { count: 'exact', head: true })
      .eq('user_id', userId).or(`wallet_id.eq.${walletId},to_wallet_id.eq.${walletId}`),
    supabase.from('salaries').select('id', { count: 'exact', head: true }).eq('user_id', userId).eq('wallet_id', walletId),
    supabase.from('goals').select('id', { count: 'exact', head: true }).eq('user_id', userId).eq('wallet_id', walletId),
    supabase.from('recurring_transactions').select('id', { count: 'exact', head: true })
      .eq('user_id', userId).or(`wallet_id.eq.${walletId},to_wallet_id.eq.${walletId}`),
  ])
  const w = walletRes.data
  if (walletRes.error || !w) return null
  const failed = [txRes, salaryRes, goalRes, ruleRes].some((r) => r.error)
  const disposable = !failed && isDisposableSalaryWallet({
    kind: w.kind,
    opening_balance: w.opening_balance,
    transactions: txRes.count ?? 1,
    otherSalaries: salaryRes.count ?? 1,
    goals: goalRes.count ?? 1,
    rules: ruleRes.count ?? 1,
  })
  if (!disposable) return { name: w.name, deleted: false }

  // FK NO ACTION backstop: a transaction added meanwhile makes this fail, and the wallet stays.
  const { data: gone, error } = await supabase.from('wallets').delete().eq('id', walletId).eq('user_id', userId).select('id')
  if (error) mapError(error, 'salaries:wallet')
  return { name: w.name, deleted: !error && (gone?.length ?? 0) > 0 }
}


export async function createSalaryAllocationAction(input: unknown): Promise<ActionResult<Database['public']['Tables']['salary_allocations']['Row']>> {
  const parsed = parseOrError(allocationCreateSchema, input)
  if (!parsed.success) return parsed
  const supabase = await createServerSupabase()
  const user = await getCurrentUser()
  if (!user) return { success: false, error: 'Not authenticated' }
  const { data: salary } = await supabase
    .from('salaries')
    .select('id, base_salary, currency')
    .eq('id', parsed.data.salary_id)
    .eq('user_id', user.id)
    .single()

  if (!salary) return { success: false, error: 'Salary not found or access denied' }

  const { data: siblings, error: siblingsError } = await supabase
    .from('salary_allocations')
    .select('id, percentage')
    .eq('salary_id', salary.id)
  if (siblingsError) return { success: false, error: mapError(siblingsError, 'salaries') }
  const existing = (siblings ?? []) as Pick<AllocationRow, 'id' | 'percentage'>[]
  if (!fitsWithinSalary(existing, parsed.data.percentage)) return overAllocatedError(existing)

  const { data: created, error } = await (supabase
    .from('salary_allocations')
    .insert({
      salary_id: salary.id,
      category: parsed.data.category,
      category_id: parsed.data.category_id ?? null,
      percentage: parsed.data.percentage,
      allocated_amount: allocationAmount(salary.base_salary, parsed.data.percentage, salary.currency),
    })
    .select()
    .single())

  if (error) return { success: false, error: mapError(error, 'salaries') }
  if (!created) return { success: false, error: 'Failed to create allocation' }
  revalidatePath('/')
  revalidatePath('/dashboard')
  revalidatePath('/salaries')
  return { success: true, data: created }
}

export async function updateSalaryAllocationAction(id: unknown, input: unknown): Promise<ActionResult<Database['public']['Tables']['salary_allocations']['Row']>> {
  const parsedId = parseOrError(uuidSchema, id)
  if (!parsedId.success) return parsedId
  const parsed = parseOrError(allocationUpdateSchema, input)
  if (!parsed.success) return parsed
  const supabase = await createServerSupabase()
  const user = await getCurrentUser()
  if (!user) return { success: false, error: 'Not authenticated' }
  const { data: existing } = await (supabase
    .from('salary_allocations')
    .select('id, percentage, salary_id, salaries!inner(user_id, base_salary, currency)')
    .eq('id', parsedId.data)
    .eq('salaries.user_id', user.id)
    .single())

  if (!existing) return { success: false, error: 'Allocation not found or access denied' }
  const salary = Array.isArray(existing.salaries) ? existing.salaries[0] : existing.salaries
  if (!salary) return { success: false, error: 'Allocation not found or access denied' }

  const percentage = parsed.data.percentage ?? existing.percentage
  if (parsed.data.percentage !== undefined) {
    const { data: siblings, error: siblingsError } = await supabase
      .from('salary_allocations')
      .select('id, percentage')
      .eq('salary_id', existing.salary_id)
    if (siblingsError) return { success: false, error: mapError(siblingsError, 'salaries') }
    const all = (siblings ?? []) as Pick<AllocationRow, 'id' | 'percentage'>[]
    if (!fitsWithinSalary(all, percentage, existing.id)) return overAllocatedError(all, existing.id)
  }

  const { data: updated, error: updateError } = await (supabase
    .from('salary_allocations')
    .update({ ...parsed.data, allocated_amount: allocationAmount(salary.base_salary, percentage, salary.currency) })
    .eq('id', parsedId.data)
    .select()
    .single())

  if (updateError) return { success: false, error: mapError(updateError, 'salaries') }
  if (!updated) return { success: false, error: 'Failed to update allocation' }
  revalidatePath('/')
  revalidatePath('/dashboard')
  revalidatePath('/salaries')
  return { success: true, data: updated }
}

export async function deleteSalaryAllocationAction(id: unknown): Promise<ActionResult<null>> {
  const parsedId = parseOrError(uuidSchema, id)
  if (!parsedId.success) return parsedId
  const supabase = await createServerSupabase()
  const user = await getCurrentUser()
  if (!user) return { success: false, error: 'Not authenticated' }
  const { data: existing } = await (supabase
    .from('salary_allocations')
    .select('id, salaries!inner(user_id)')
    .eq('id', parsedId.data)
    .eq('salaries.user_id', user.id)
    .single())

  if (!existing) return { success: false, error: 'Allocation not found or access denied' }

  const { error } = await (supabase
    .from('salary_allocations')
    .delete()
    .eq('id', parsedId.data))

  if (error) return { success: false, error: mapError(error, 'salaries') }
  revalidatePath('/')
  revalidatePath('/dashboard')
  revalidatePath('/salaries')
  return { success: true, data: null }
}

const PAYMENT_COLUMNS = 'id, salary_id, wallet_id, date, amount, note, created_at'

/** Every recorded salary payment of the user, newest first. */
async function fetchSalaryPayments(supabase: ServerClient, userId: string, salaryId?: string): Promise<SalaryPayment[]> {
  let query = supabase
    .from('transactions')
    .select(PAYMENT_COLUMNS)
    .eq('user_id', userId)
    .eq('type', 'Income')
    .not('salary_id', 'is', null)
  if (salaryId) query = query.eq('salary_id', salaryId)
  const { data, error } = await query.order('date', { ascending: false }).order('created_at', { ascending: false })
  if (error) throw error
  return (data ?? []) as SalaryPayment[]
}

export interface SalariesPageData {
  salaries: SalaryRow[]
  salaryAllocations: AllocationRow[]
  payments: SalaryPayment[]
  wallets: WalletWithBalance[]
}

export async function refreshSalariesAction(): Promise<ActionResult<SalariesPageData>> {
  noStore()
  try {
    const supabase = await createServerSupabase()
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Not authenticated' }

    const [salariesRes, payments, wallets] = await Promise.all([
      supabase
        .from('salaries')
        .select('*, salary_allocations(*)')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false }),
      fetchSalaryPayments(supabase, user.id),
      fetchWalletsWithBalances(supabase, user.id),
    ])
    if (salariesRes.error) throw salariesRes.error

    const joinedData = salariesRes.data || []
    const salaries = joinedData.map((s) => {
      const rest: Omit<typeof s, 'salary_allocations'> & Partial<Pick<typeof s, 'salary_allocations'>> = { ...s }
      delete rest.salary_allocations
      return rest
    })
    const salaryAllocations = joinedData.flatMap((s) => s.salary_allocations || [])

    return { success: true, data: { salaries, salaryAllocations, payments, wallets } }
  } catch (err: unknown) {
    return { success: false, error: mapError(err, 'salaries', 'Server error refreshing salaries') }
  }
}

export interface SalaryDetailsData {
  salary: SalaryRow
  allocations: AllocationRow[]
  /** Newest first */
  payments: SalaryPayment[]
  /** The wallet the salary is paid into (null if unlinked) */
  wallet: WalletWithBalance | null
  /** Money in and out of that wallet from the last payment date to today */
  flowSinceLastPay: WalletFlow | null
  /** Today in the user's timezone */
  today: string
  /** This pay period's budgets (allocations with a spending category) */
  budgets: Budget[]
  /** "Record automatically on pay day": off, on, or on but paused */
  autoPay: 'off' | 'on' | 'paused'
}

export async function getSalaryByIdAction(id: unknown): Promise<ActionResult<SalaryDetailsData>> {
  noStore()
  const parsedId = parseOrError(uuidSchema, id)
  if (!parsedId.success) return parsedId
  try {
    const supabase = await createServerSupabase()
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Not authenticated' }

    const { data: queryData, error: queryError } = await (supabase
      .from('salaries')
      .select('*, salary_allocations(*)')
      .eq('id', parsedId.data)
      .eq('user_id', user.id)
      .maybeSingle())

    if (queryError) throw queryError
    if (!queryData) return { success: false, error: 'Salary not found' }
    const { salary_allocations, ...salary } = queryData

    const [payments, wallets, today] = await Promise.all([
      fetchSalaryPayments(supabase, user.id, salary.id),
      fetchWalletsWithBalances(supabase, user.id),
      getUserToday(),
    ])
    const wallet = wallets.find((w) => w.id === salary.wallet_id) ?? null
    const last = latestPayment(payments)
    const budgets = await fetchBudgets(supabase, user.id, today, salary.id)
    const { data: autoRule, error: autoError } = await supabase
      .from('recurring_transactions').select('paused').eq('salary_id', salary.id).maybeSingle()
    if (autoError) throw autoError
    const autoPay = !autoRule ? 'off' : autoRule.paused ? 'paused' : 'on'

    let flowSinceLastPay: WalletFlow | null = null
    if (wallet && last) {
      const { data: flow, error: flowError } = await supabase.rpc('get_wallet_flow', {
        p_wallet: wallet.id,
        p_from: last.date,
        p_to: today,
      })
      if (flowError) throw flowError
      flowSinceLastPay = (Array.isArray(flow) ? flow[0] : flow) ?? null
    }

    return {
      success: true,
      data: { salary, allocations: salary_allocations || [], payments, wallet, flowSinceLastPay, today, budgets, autoPay },
    }
  } catch (err: unknown) {
    return { success: false, error: mapError(err, 'salaries', 'Server error fetching salary') }
  }
}
