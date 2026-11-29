import { useSupabaseAuth } from '@/providers/SupabaseAuthProvider';
import { resolveRate } from '@/lib/utils/money';

/** LBP-per-USD rate from system_config (loaded server-side), with fallback. */
export function useExchangeRate(): number {
  const { systemConfig } = useSupabaseAuth();
  return resolveRate(systemConfig?.exchange_rate_lbp_usd);
}
