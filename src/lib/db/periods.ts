import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/types/database';
import type { AggregateRow } from '@/lib/utils/aggregates';
import { fetchAggregates } from '@/lib/db/aggregates';
import { periodRange, splitRange, type Period } from '@/lib/utils/periods';

type Client = SupabaseClient<Database>;

export interface PeriodTotals {
  period: Period;
  /** Sums per month bucket, type, category and currency over the whole period */
  rows: AggregateRow[];
  /** e.g. 'JANUARY 2027', '2027', 'ALL TIME' */
  label: string;
  /** The period's first and last day (null for "all time" with no transactions) */
  from: string | null;
  to: string | null;
}

/**
 * Server-side sums for a period. "All time" runs from the user's first
 * transaction; it is fetched in pieces because the aggregates RPC accepts at
 * most 400 days per call (RLS applies to every call).
 */
export async function fetchPeriodTotals(supabase: Client, userId: string, period: Period, today: string): Promise<PeriodTotals> {
  let span = { earliest: null as string | null, latest: null as string | null };
  if (period === 'all') {
    const [first, last] = await Promise.all([
      supabase.from('transactions').select('date').eq('user_id', userId).order('date', { ascending: true }).limit(1),
      supabase.from('transactions').select('date').eq('user_id', userId).order('date', { ascending: false }).limit(1),
    ]);
    if (first.error) throw first.error;
    if (last.error) throw last.error;
    span = { earliest: first.data?.[0]?.date ?? null, latest: last.data?.[0]?.date ?? null };
  }

  const range = periodRange(period, today, span);
  if (!range) return { period, rows: [], label: 'ALL TIME', from: null, to: null };

  const parts = await Promise.all(
    splitRange(range.from, range.to).map((p) => fetchAggregates(supabase, p.from, p.to, 'month'))
  );
  return { period, rows: parts.flat(), label: range.label, from: range.from, to: range.to };
}
