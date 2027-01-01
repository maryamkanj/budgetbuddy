import { createServerSupabase } from '@/lib/db/server'
import { getCurrentUser, getCurrentProfile } from '@/lib/db/auth'
import { SubscriptionTier, PLAN_LIMITS, isUnlimited } from '@/lib/config/plans'
import { monthStartUTC } from '@/lib/utils/date'

export type ActionResult<T> = 
  | { success: true; data: T }
  | { success: false; error: string }

const PG_ERROR_MESSAGES: Record<string, string> = {
  '23505': 'This item already exists',
  '23503': 'This item is in use or references something that no longer exists',
  '23514': 'The submitted values are not allowed',
  '42501': 'You do not have permission to perform this action',
}

/** Business-rule errors raised by our own triggers (006_wallets.sql): fixed texts, safe to show. */
const APP_RULE_CODE = 'BB400'

/**
 * Logs the real error server-side and returns a generic, safe message for the client.
 * Never return raw error.message to the client: it can leak schema/constraint/policy names.
 */
export function mapError(err: unknown, context: string, fallback = 'Something went wrong. Please try again.'): string {
  console.error(`[${context}]`, err)
  const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code: unknown }).code) : ''
  if (code === APP_RULE_CODE) {
    const message = (err as { message?: unknown }).message
    if (typeof message === 'string' && message.length > 0 && message.length <= 200) return message
  }
  return PG_ERROR_MESSAGES[code] ?? fallback
}

/** The signed-in user plus their plan tier; both are fetched once per request. */
export async function getAuthenticatedUser() {
  const user = await getCurrentUser()
  if (!user) return { user: null, tier: null as SubscriptionTier | null }
  const profile = await getCurrentProfile()
  const tier: SubscriptionTier = profile?.subscription_tier ?? 'Free'
  return { user, tier }
}

type LimitedResource = 'transactions' | 'goals' | 'salaries' | 'wallets'

const RESOURCE_LABEL: Record<LimitedResource, string> = {
  transactions: 'transactions per month',
  goals: 'goals',
  salaries: 'salaries',
  wallets: 'wallets',
}

/**
 * Server-side plan limit check, used by every create action.
 * Returns null when the user may create another row, or an error result when at the limit.
 * Note: count-then-insert is not atomic; parallel requests can exceed the limit by a few rows.
 */
export async function enforcePlanLimit(
  supabase: Awaited<ReturnType<typeof createServerSupabase>>,
  userId: string,
  tier: SubscriptionTier,
  resource: LimitedResource
): Promise<{ success: false; error: string } | null> {
  const limit = PLAN_LIMITS[tier][resource]
  if (isUnlimited(limit)) return null

  let query = supabase
    .from(resource)
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
  // By creation time, not the transaction's date: a backdated entry still counts.
  if (resource === 'transactions') query = query.gte('created_at', monthStartUTC())
  // Same rule as the DB trigger: wallets in use that the user made themselves
  if (resource === 'wallets') query = query.is('archived_at', null).eq('system_created', false)

  const { count, error } = await query
  if (error) return { success: false, error: mapError(error, `limit:${resource}`) }

  if ((count ?? 0) >= limit) {
    return {
      success: false,
      error: `You have reached the ${tier} plan limit of ${limit} ${RESOURCE_LABEL[resource]}. Please upgrade your plan.`,
    }
  }
  return null
}
