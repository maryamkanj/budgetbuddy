import { createServerSupabase } from '@/lib/db/server'
import { SubscriptionTier } from '@/lib/config/plans'

export type ActionResult<T> = 
  | { success: true; data: T }
  | { success: false; error: string }

const PG_ERROR_MESSAGES: Record<string, string> = {
  '23505': 'This item already exists',
  '23503': 'This item is in use or references something that no longer exists',
  '23514': 'The submitted values are not allowed',
  '42501': 'You do not have permission to perform this action',
}

/**
 * Logs the real error server-side and returns a generic, safe message for the client.
 * Never return raw error.message to the client: it can leak schema/constraint/policy names.
 */
export function mapError(err: unknown, context: string, fallback = 'Something went wrong. Please try again.'): string {
  console.error(`[${context}]`, err)
  const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code: unknown }).code) : ''
  return PG_ERROR_MESSAGES[code] ?? fallback
}

export async function getAuthenticatedUser(supabase: Awaited<ReturnType<typeof createServerSupabase>>) {
  const { data: { user }, error } = await supabase.auth.getUser()
  if (error || !user) return { user: null, tier: null as SubscriptionTier | null }

  const client = supabase
  const { data: profile } = await client
    .from('users')
    .select('subscription_tier')
    .eq('id', user.id)
    .single()

  const tier: SubscriptionTier = profile?.subscription_tier ?? 'Free'
  return { user, tier }
}

export async function countAll(
  supabase: Awaited<ReturnType<typeof createServerSupabase>>,
  table: 'goals' | 'salaries',
  userId: string
): Promise<number> {
  const client = supabase
  const { count } = await client
    .from(table)
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)

  return count ?? 0
}
