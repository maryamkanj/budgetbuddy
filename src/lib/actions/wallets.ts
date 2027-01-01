'use server'

import { revalidatePath } from 'next/cache'
import { getCurrentUser } from '@/lib/db/auth'
import { createServerSupabase } from '@/lib/db/server'
import { ActionResult, enforcePlanLimit, getAuthenticatedUser, mapError } from '@/lib/actions/actionUtils'
import { parseOrError, uuidSchema, walletCreateSchema, walletUpdateSchema } from '@/lib/validation'
import { withBalances, type Wallet, type WalletWithBalance } from '@/lib/utils/wallets'

// Ownership, the plan limit, name uniqueness and "currency fixed once in use"
// are also enforced in the database (006_wallets.sql); the checks here give
// friendlier messages first.

function revalidateWalletPages() {
  revalidatePath('/')
  revalidatePath('/dashboard')
  revalidatePath('/transactions')
  revalidatePath('/salaries')
  revalidatePath('/wallets')
}

const DUPLICATE_NAME = 'You already have a wallet with this name'
const isUniqueViolation = (err: { code?: string } | null) => err?.code === '23505'

/** Every wallet of the user (archived included, oldest first) with its computed balance. */
export async function listWalletsAction(): Promise<ActionResult<WalletWithBalance[]>> {
  const supabase = await createServerSupabase()
  const user = await getCurrentUser()
  if (!user) return { success: false, error: 'Not authenticated' }

  const [walletsRes, balancesRes] = await Promise.all([
    supabase.from('wallets').select('*').eq('user_id', user.id).order('created_at').order('id'),
    supabase.rpc('get_wallet_balances'),
  ])
  if (walletsRes.error) return { success: false, error: mapError(walletsRes.error, 'wallets') }
  if (balancesRes.error) return { success: false, error: mapError(balancesRes.error, 'wallets') }
  return { success: true, data: withBalances(walletsRes.data ?? [], balancesRes.data ?? []) }
}

export async function createWalletAction(input: unknown): Promise<ActionResult<Wallet>> {
  const parsed = parseOrError(walletCreateSchema, input)
  if (!parsed.success) return parsed
  const supabase = await createServerSupabase()
  const { user, tier } = await getAuthenticatedUser()
  if (!user || !tier) return { success: false, error: 'Not authenticated' }

  const limitError = await enforcePlanLimit(supabase, user.id, tier, 'wallets')
  if (limitError) return limitError

  const { data, error } = await supabase
    .from('wallets')
    .insert({
      user_id: user.id,
      name: parsed.data.name,
      kind: parsed.data.kind,
      currency: parsed.data.currency,
      opening_balance: parsed.data.opening_balance ?? 0,
    })
    .select()
    .single()

  if (isUniqueViolation(error)) return { success: false, error: DUPLICATE_NAME }
  if (error || !data) return { success: false, error: mapError(error, 'wallets') }
  revalidateWalletPages()
  return { success: true, data }
}

/** Rename, change the type, or set the starting balance. */
export async function updateWalletAction(id: unknown, input: unknown): Promise<ActionResult<Wallet>> {
  const parsedId = parseOrError(uuidSchema, id)
  if (!parsedId.success) return parsedId
  const parsed = parseOrError(walletUpdateSchema, input)
  if (!parsed.success) return parsed
  const supabase = await createServerSupabase()
  const user = await getCurrentUser()
  if (!user) return { success: false, error: 'Not authenticated' }

  const update: { name?: string; kind?: Wallet['kind']; opening_balance?: number } = {}
  if (parsed.data.name !== undefined) update.name = parsed.data.name
  if (parsed.data.kind !== undefined) update.kind = parsed.data.kind
  if (parsed.data.opening_balance !== undefined) update.opening_balance = parsed.data.opening_balance

  const { data, error } = await supabase
    .from('wallets')
    .update(update)
    .eq('id', parsedId.data)
    .eq('user_id', user.id)
    .select()
    .maybeSingle()

  if (isUniqueViolation(error)) return { success: false, error: DUPLICATE_NAME }
  if (error) return { success: false, error: mapError(error, 'wallets') }
  if (!data) return { success: false, error: 'Wallet not found' }
  revalidateWalletPages()
  return { success: true, data }
}

/**
 * Archive (hide from pickers, keep history and balance) or bring back.
 * Bringing a wallet back counts toward the plan limit again.
 */
export async function setWalletArchivedAction(id: unknown, archived: unknown): Promise<ActionResult<Wallet>> {
  const parsedId = parseOrError(uuidSchema, id)
  if (!parsedId.success) return parsedId
  if (typeof archived !== 'boolean') return { success: false, error: 'Invalid input' }
  const supabase = await createServerSupabase()
  const { user, tier } = await getAuthenticatedUser()
  if (!user || !tier) return { success: false, error: 'Not authenticated' }

  if (!archived) {
    const limitError = await enforcePlanLimit(supabase, user.id, tier, 'wallets')
    if (limitError) return limitError
  }

  const { data, error } = await supabase
    .from('wallets')
    .update({ archived_at: archived ? new Date().toISOString() : null })
    .eq('id', parsedId.data)
    .eq('user_id', user.id)
    .select()
    .maybeSingle()

  if (isUniqueViolation(error)) return { success: false, error: 'Another wallet in use already has this name. Rename it first.' }
  if (error) return { success: false, error: mapError(error, 'wallets') }
  if (!data) return { success: false, error: 'Wallet not found' }
  revalidateWalletPages()
  return { success: true, data }
}

/** Only a wallet with no transactions and no salary paid into it can be deleted; otherwise archive it. */
export async function deleteWalletAction(id: unknown): Promise<ActionResult<null>> {
  const parsedId = parseOrError(uuidSchema, id)
  if (!parsedId.success) return parsedId
  const supabase = await createServerSupabase()
  const user = await getCurrentUser()
  if (!user) return { success: false, error: 'Not authenticated' }
  const walletId = parsedId.data

  const [txRes, salaryRes] = await Promise.all([
    supabase
      .from('transactions')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .or(`wallet_id.eq.${walletId},to_wallet_id.eq.${walletId}`),
    supabase
      .from('salaries')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .eq('wallet_id', walletId),
  ])
  if (txRes.error) return { success: false, error: mapError(txRes.error, 'wallets') }
  if (salaryRes.error) return { success: false, error: mapError(salaryRes.error, 'wallets') }
  if ((txRes.count ?? 0) > 0) {
    return { success: false, error: 'This wallet has transactions. Archive it instead to keep its history.' }
  }
  if ((salaryRes.count ?? 0) > 0) {
    return { success: false, error: 'A salary is paid into this wallet. Change the salary first, or archive the wallet.' }
  }

  const { data, error } = await supabase
    .from('wallets')
    .delete()
    .eq('id', walletId)
    .eq('user_id', user.id)
    .select('id')

  if (error) return { success: false, error: mapError(error, 'wallets') }
  if (!data || data.length === 0) return { success: false, error: 'Wallet not found' }
  revalidateWalletPages()
  return { success: true, data: null }
}
