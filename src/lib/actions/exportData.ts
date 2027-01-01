'use server'

import { getCurrentUser } from '@/lib/db/auth'
import { createServerSupabase } from '@/lib/db/server'
import { unstable_noStore as noStore } from 'next/cache'
import { ActionResult, mapError } from '@/lib/actions/actionUtils'
import type { ExportData } from '@/lib/utils/dataExport'

/** Supabase returns at most 1000 rows per request, so the export reads in chunks. */
const CHUNK = 1000
/** Safety cap so one export cannot run unbounded. */
const MAX_ROWS = 50_000

async function readAll<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const rows: T[] = []
  for (let from = 0; from < MAX_ROWS; from += CHUNK) {
    const { data, error } = await page(from, from + CHUNK - 1)
    if (error) throw error
    rows.push(...(data ?? []))
    if (!data || data.length < CHUNK) break
  }
  return rows
}

/**
 * Everything the signed-in user owns, for the CSV export in settings. Read on
 * the server so the file never depends on which pages the browser has visited.
 */
export async function getExportDataAction(): Promise<ActionResult<ExportData>> {
  noStore()
  try {
    const supabase = await createServerSupabase()
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Not authenticated' }

    const [profileRes, transactions, goals, salaries, wallets, categoriesRes] = await Promise.all([
      supabase.from('users').select('*').eq('id', user.id).single(),
      readAll((from, to) => supabase.from('transactions').select('*').eq('user_id', user.id)
        .order('date', { ascending: false }).order('id', { ascending: false }).range(from, to)),
      readAll((from, to) => supabase.from('goals').select('*').eq('user_id', user.id)
        .order('deadline', { ascending: true }).order('id').range(from, to)),
      readAll((from, to) => supabase.from('salaries').select('*, salary_allocations(*)').eq('user_id', user.id)
        .order('created_at', { ascending: false }).order('id').range(from, to)),
      readAll((from, to) => supabase.from('wallets').select('*').eq('user_id', user.id)
        .order('created_at').order('id').range(from, to)),
      // RLS returns the system defaults plus the user's own
      supabase.from('categories').select('id, name'),
    ])
    if (profileRes.error) throw profileRes.error
    if (categoriesRes.error) throw categoriesRes.error

    return {
      success: true,
      data: { profile: profileRes.data, transactions, goals, salaries, wallets, categories: categoriesRes.data },
    }
  } catch (err: unknown) {
    return { success: false, error: mapError(err, 'export', 'Could not export your data. Please try again.') }
  }
}
