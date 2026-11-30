'use server'

import { createServerSupabase } from '@/lib/db/server'
import { Database } from '@/types/database'
import { revalidatePath, unstable_noStore as noStore } from 'next/cache'
import { getAuthenticatedUser, enforcePlanLimit, ActionResult, mapError } from '@/lib/actions/actionUtils'
import { parseOrError, uuidSchema, goalCreateSchema, goalUpdateSchema } from '@/lib/validation'
import { storedGoalStatus } from '@/lib/utils/goals'

export async function createGoalAction(input: unknown): Promise<ActionResult<Database['public']['Tables']['goals']['Row']>> {
  const parsed = parseOrError(goalCreateSchema, input)
  if (!parsed.success) return parsed
  const supabase = await createServerSupabase()
  const { user, tier } = await getAuthenticatedUser(supabase)

  if (!user || !tier) return { success: false, error: 'Not authenticated' }

  const limitError = await enforcePlanLimit(supabase, user.id, tier, 'goals')
  if (limitError) return limitError

  const { status: requested, ...fields } = parsed.data
  const status = storedGoalStatus(fields.current_amount, fields.target_amount, requested === 'Failed')

  const client = supabase
  const { data: created, error } = await client
    .from('goals')
    .insert({ ...fields, status, user_id: user.id })
    .select()
    .single()

  if (error) return { success: false, error: mapError(error, 'goals') }
  revalidatePath('/')
  revalidatePath('/dashboard')
  revalidatePath('/goals')
  return { success: true, data: created }
}

export async function updateGoalAction(id: unknown, input: unknown): Promise<ActionResult<Database['public']['Tables']['goals']['Row']>> {
  const parsedId = parseOrError(uuidSchema, id)
  if (!parsedId.success) return parsedId
  const parsed = parseOrError(goalUpdateSchema, input)
  if (!parsed.success) return parsed
  const supabase = await createServerSupabase()
  const { user } = await getAuthenticatedUser(supabase)
  if (!user) return { success: false, error: 'Not authenticated' }

  const client = supabase
  const { data: existing } = await client
    .from('goals')
    .select('status, current_amount, target_amount')
    .eq('id', parsedId.data)
    .eq('user_id', user.id)
    .single()
  if (!existing) return { success: false, error: 'Goal not found or access denied' }

  // Status is always re-derived from the merged amounts; Failed sticks until explicitly reset.
  const { status: requested, ...fields } = parsed.data
  const markedFailed = requested ? requested === 'Failed' : existing.status === 'Failed'
  const status = storedGoalStatus(
    fields.current_amount ?? existing.current_amount,
    fields.target_amount ?? existing.target_amount,
    markedFailed
  )

  const { data: updated, error } = await client
    .from('goals')
    .update({ ...fields, status })
    .eq('id', parsedId.data)
    .eq('user_id', user.id)
    .select()
    .single()

  if (error) return { success: false, error: mapError(error, 'goals') }
  revalidatePath('/')
  revalidatePath('/dashboard')
  revalidatePath('/goals')
  return { success: true, data: updated }
}

export async function deleteGoalAction(id: unknown): Promise<ActionResult<null>> {
  const parsedId = parseOrError(uuidSchema, id)
  if (!parsedId.success) return parsedId
  const supabase = await createServerSupabase()
  const { user } = await getAuthenticatedUser(supabase)
  if (!user) return { success: false, error: 'Not authenticated' }

  const client = supabase
  const { error } = await client
    .from('goals')
    .delete()
    .eq('id', parsedId.data)
    .eq('user_id', user.id)

  if (error) return { success: false, error: mapError(error, 'goals') }
  revalidatePath('/')
  revalidatePath('/dashboard')
  revalidatePath('/goals')
  return { success: true, data: null }
}

export async function refreshGoalsAction(): Promise<ActionResult<Database['public']['Tables']['goals']['Row'][]>> {
  noStore()
  try {
    const supabase = await createServerSupabase()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { success: false, error: 'Not authenticated' }

    const { data, error } = await supabase
      .from('goals')
      .select('*')
      .eq('user_id', user.id)
      .order('deadline', { ascending: true })

    if (error) throw error
    return { success: true, data: data || [] }
  } catch (err: unknown) {
    console.error('Goals refresh fail:', err)
    return { success: false, error: mapError(err, 'goals', 'Server error refreshing goals') }
  }
}

