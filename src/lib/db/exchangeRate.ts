import 'server-only';
import { cache } from 'react';
import { createServerSupabase } from '@/lib/db/server';
import { DEFAULT_EXCHANGE_RATE, resolveRate } from '@/lib/utils/money';

export const EXCHANGE_RATE_KEY = 'exchange_rate_lbp_usd';

/**
 * LBP-per-USD rate from system_config, cached for the duration of one request.
 * Falls back to DEFAULT_EXCHANGE_RATE if the row is missing, unreadable or invalid.
 */
export const getExchangeRate = cache(async (): Promise<number> => {
  try {
    const supabase = await createServerSupabase();
    const { data, error } = await supabase
      .from('system_config')
      .select('value')
      .eq('key', EXCHANGE_RATE_KEY)
      .maybeSingle();
    if (error || !data) return DEFAULT_EXCHANGE_RATE;
    return resolveRate(data.value);
  } catch {
    return DEFAULT_EXCHANGE_RATE;
  }
});
