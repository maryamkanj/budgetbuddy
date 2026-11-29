'use server'

import { createServerSupabase } from '@/lib/db/server'
import { Database } from '@/types/database'
import { revalidatePath, unstable_noStore as noStore } from 'next/cache'
import { getAuthenticatedUser, enforcePlanLimit, ActionResult, mapError } from '@/lib/actions/actionUtils'
import { parseOrError, uuidSchema, transactionCreateSchema, transactionUpdateSchema } from '@/lib/validation'

export async function createTransactionAction(input: unknown): Promise<ActionResult<Database['public']['Tables']['transactions']['Row']>> {
  noStore()
  const parsed = parseOrError(transactionCreateSchema, input)
  if (!parsed.success) return parsed
  const supabase = await createServerSupabase()
  const { user, tier } = await getAuthenticatedUser(supabase)

  if (!user || !tier) return { success: false, error: 'Not authenticated' }

  const limitError = await enforcePlanLimit(supabase, user.id, tier, 'transactions')
  if (limitError) return limitError

  const client = supabase
  const { data: created, error } = await client
    .from('transactions')
    .insert({ ...parsed.data, user_id: user.id })
    .select()
    .single()

  if (error) return { success: false, error: mapError(error, 'transactions') }
  revalidatePath('/')
  revalidatePath('/transactions')
  revalidatePath('/dashboard')
  revalidatePath('/reports')
  return { success: true, data: created }
}

export async function updateTransactionAction(id: unknown, input: unknown): Promise<ActionResult<Database['public']['Tables']['transactions']['Row']>> {
  noStore()
  const parsedId = parseOrError(uuidSchema, id)
  if (!parsedId.success) return parsedId
  const parsed = parseOrError(transactionUpdateSchema, input)
  if (!parsed.success) return parsed
  const supabase = await createServerSupabase()
  const { user } = await getAuthenticatedUser(supabase)
  if (!user) return { success: false, error: 'Not authenticated' }

  const client = supabase
  const { data: updated, error } = await client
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
  return { success: true, data: updated }
}

export async function deleteTransactionAction(id: unknown): Promise<ActionResult<null>> {
  noStore()
  const parsedId = parseOrError(uuidSchema, id)
  if (!parsedId.success) return parsedId
  const supabase = await createServerSupabase()
  const { user } = await getAuthenticatedUser(supabase)
  if (!user) return { success: false, error: 'Not authenticated' }

  const client = supabase
  const { error } = await client
    .from('transactions')
    .delete()
    .eq('id', parsedId.data)
    .eq('user_id', user.id)

  if (error) return { success: false, error: mapError(error, 'transactions') }

  revalidatePath('/')
  revalidatePath('/transactions')
  revalidatePath('/dashboard')
  revalidatePath('/reports')

  return { success: true, data: null }
}

