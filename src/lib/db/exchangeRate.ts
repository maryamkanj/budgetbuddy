import 'server-only';
import { cache } from 'react';
import { createServerSupabase } from '@/lib/db/server';
import { DEFAULT_EXCHANGE_RATE, resolveRate } from '@/lib/utils/money';

export const EXCHANGE_RATE_KEY = 'exchange_rate_lbp_usd';
/** systemConfig key for when the global rate was last changed */
export const EXCHANGE_RATE_UPDATED_KEY = 'exchange_rate_lbp_usd_updated_at';

/**
 * The global LBP-per-USD rate from system_config and when it was last changed,
 * cached for the duration of one request. A user's own rate (users.exchange_rate)
 * takes precedence in the app; see src/lib/utils/exchangeRate.ts.
 * Falls back to DEFAULT_EXCHANGE_RATE if the row is missing, unreadable or invalid.
 */
export const getExchangeRate = cache(async (): Promise<{ rate: number; updatedAt: string | null }> => {
  try {
    const supabase = await createServerSupabase();
    const { data, error } = await supabase
      .from('system_config')
      .select('value, updated_at')
      .eq('key', EXCHANGE_RATE_KEY)
      .maybeSingle();
    if (error || !data) return { rate: DEFAULT_EXCHANGE_RATE, updatedAt: null };
    return { rate: resolveRate(data.value), updatedAt: data.updated_at ?? null };
  } catch {
    return { rate: DEFAULT_EXCHANGE_RATE, updatedAt: null };
  }
});
