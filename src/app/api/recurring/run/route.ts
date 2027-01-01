import { NextResponse, type NextRequest } from 'next/server'
import { runDueRecurring } from '@/lib/db/recurringRun'

export const dynamic = 'force-dynamic'

/**
 * Adds the signed-in user's due repeating transactions (as that user: RLS
 * and every database rule apply). Same-origin POST only, like a Server Action.
 */
export async function POST(request: NextRequest) {
  const origin = request.headers.get('origin')
  if (!origin || new URL(origin).host !== request.headers.get('host')) {
    return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 })
  }
  const result = await runDueRecurring()
  const status = result.success ? 200 : result.error === 'Not authenticated' ? 401 : 500
  return NextResponse.json(result, { status, headers: { 'Cache-Control': 'no-store' } })
}
