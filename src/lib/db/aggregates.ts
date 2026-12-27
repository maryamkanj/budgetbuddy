import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/types/database';
import type { AggregateRow } from '@/lib/utils/aggregates';
import { aggregateRangeSchema } from '@/lib/validation';
import { getCurrentProfile } from '@/lib/db/auth';
import { todayInTimeZone } from '@/lib/utils/date';

type Client = SupabaseClient<Database>;

/** Server-side sums from the get_transaction_aggregates RPC (RLS applies). */
export async function fetchAggregates(
  supabase: Client,
  from: string,
  to: string,
  bucket: 'week' | 'month'
): Promise<AggregateRow[]> {
  const args = aggregateRangeSchema.parse({ from, to, bucket });
  const { data, error } = await supabase.rpc('get_transaction_aggregates', {
    p_from: args.from,
    p_to: args.to,
    p_bucket: args.bucket,
  });
  if (error) throw error;
  return (data ?? []) as AggregateRow[];
}

/** Today's date (YYYY-MM-DD) in the signed-in user's profile timezone (profile is cached per request). */
export async function getUserToday(): Promise<string> {
  try {
    const profile = await getCurrentProfile();
    return todayInTimeZone(profile?.timezone);
  } catch {
    return todayInTimeZone('UTC');
  }
}
