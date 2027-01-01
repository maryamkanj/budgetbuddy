'use server'

import { getCurrentUser } from '@/lib/db/auth'
import { createServerSupabase } from '@/lib/db/server'
import { Database } from '@/types/database'
import { revalidatePath } from 'next/cache'
import { getAuthenticatedUser, enforcePlanLimit, ActionResult, mapError } from '@/lib/actions/actionUtils'
import { parseOrError, uuidSchema, transactionCreateSchema, transactionUpdateSchema } from '@/lib/validation'

export async function createTransactionAction(input: unknown): Promise<ActionResult<Database['public']['Tables']['transactions']['Row']>> {
  const parsed = parseOrError(transactionCreateSchema, input)
  if (!parsed.success) return parsed
  const supabase = await createServerSupabase()
  const { user, tier } = await getAuthenticatedUser()

  if (!user || !tier) return { success: false, error: 'Not authenticated' }

  const limitError = await enforcePlanLimit(supabase, user.id, tier, 'transactions')
  if (limitError) return limitError
  const { data: created, error } = await supabase
    .from('transactions')
    .insert({ ...parsed.data, user_id: user.id })
    .select()
    .single()

  if (error) return { success: false, error: mapError(error, 'transactions') }
  revalidatePath('/')
  revalidatePath('/transactions')
  revalidatePath('/dashboard')
  revalidatePath('/reports')
  revalidatePath('/wallets')
  revalidatePath('/goals')
  return { success: true, data: created }
}

export async function updateTransactionAction(id: unknown, input: unknown): Promise<ActionResult<Database['public']['Tables']['transactions']['Row']>> {
  const parsedId = parseOrError(uuidSchema, id)
  if (!parsedId.success) return parsedId
  const parsed = parseOrError(transactionUpdateSchema, input)
  if (!parsed.success) return parsed
  const supabase = await createServerSupabase()
  const user = await getCurrentUser()
  if (!user) return { success: false, error: 'Not authenticated' }
  const { data: updated, error } = await supabase
    .from('transactions')
    .update(parsed.data)
    .eq('id', parsedId.data)
    .eq('user_id', user.id)
    .select()
    .single()

  if (error) return { success: false, error: mapError(error, 'transactions') }
  revalidatePath('/')
  revalidatePath('/transactions')
  revalidatePath('/dashboard')
  revalidatePath('/reports')
  revalidatePath('/wallets')
  revalidatePath('/goals')
  return { success: true, data: updated }
}

export async function deleteTransactionAction(id: unknown): Promise<ActionResult<null>> {
  const parsedId = parseOrError(uuidSchema, id)
  if (!parsedId.success) return parsedId
  const supabase = await createServerSupabase()
  const user = await getCurrentUser()
  if (!user) return { success: false, error: 'Not authenticated' }
  const { error } = await supabase
    .from('transactions')
    .delete()
    .eq('id', parsedId.data)
    .eq('user_id', user.id)

  if (error) return { success: false, error: mapError(error, 'transactions') }

  revalidatePath('/')
  revalidatePath('/transactions')
  revalidatePath('/dashboard')
  revalidatePath('/reports')
  revalidatePath('/wallets')
  revalidatePath('/goals')

  return { success: true, data: null }
}

