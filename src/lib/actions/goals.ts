'use server'

import { createServerSupabase } from '@/lib/db/server'
import { Database } from '@/types/database'
import { PLAN_LIMITS } from '@/lib/config/plans'
import { revalidatePath, unstable_noStore as noStore } from 'next/cache'
import { getAuthenticatedUser, countAll, ActionResult, mapError } from '@/lib/actions/actionUtils'
import { parseOrError, uuidSchema, goalCreateSchema, goalUpdateSchema } from '@/lib/validation'

export async function createGoalAction(input: unknown): Promise<ActionResult<Database['public']['Tables']['goals']['Row']>> {
  noStore()
  const parsed = parseOrError(goalCreateSchema, input)
  if (!parsed.success) return parsed
  const supabase = await createServerSupabase()
  const { user, tier } = await getAuthenticatedUser(supabase)

  if (!user || !tier) return { success: false, error: 'Not authenticated' }

  const limit = PLAN_LIMITS[tier].goals
  const used = await countAll(supabase, 'goals', user.id)

  if (used >= limit) {
    return {
      success: false,
      error: `You have reached the ${tier} plan limit of ${limit} goals. Please upgrade your plan.`
    }
  }

  const client = supabase
  const { data: created, error } = await client
    .from('goals')
    .insert({ ...parsed.data, user_id: user.id })
    .select()
    .single()

  if (error) return { success: false, error: mapError(error, 'goals') }
  revalidatePath('/')
  revalidatePath('/goals')
  return { success: true, data: created }
}

export async function updateGoalAction(id: unknown, input: unknown): Promise<ActionResult<Database['public']['Tables']['goals']['Row']>> {
  noStore()
  const parsedId = parseOrError(uuidSchema, id)
  if (!parsedId.success) return parsedId
  const parsed = parseOrError(goalUpdateSchema, input)
  if (!parsed.success) return parsed
  const supabase = await createServerSupabase()
  const { user } = await getAuthenticatedUser(supabase)
  if (!user) return { success: false, error: 'Not authenticated' }

  const client = supabase
  const { data: updated, error } = await client
    .from('goals')
    .update(parsed.data)
    .eq('id', parsedId.data)
    .eq('user_id', user.id)
    .select()
    .single()

  if (error) return { success: false, error: mapError(error, 'goals') }
  revalidatePath('/')
  revalidatePath('/goals')
  return { success: true, data: updated }
}

export async function deleteGoalAction(id: unknown): Promise<ActionResult<null>> {
  noStore()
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

