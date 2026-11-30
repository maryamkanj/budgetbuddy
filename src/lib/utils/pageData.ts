import 'server-only'
import { redirect } from 'next/navigation'
import type { ActionResult } from '@/lib/actions/actionUtils'

/**
 * For server pages: returns the data, sends signed-out users to /login, and
 * throws on any other error so the route's error.tsx shows a retry screen
 * (instead of rendering an empty page that looks like "no data").
 */
export function unwrapPageResult<T>(result: ActionResult<T>): T {
  if (result.success) return result.data
  if (result.error === 'Not authenticated') redirect('/login')
  throw new Error(result.error)
}
