import { useSupabaseAuth } from '@/providers/SupabaseAuthProvider';
import { rateInUse, type RateInfo } from '@/lib/utils/exchangeRate';

/** The rate in use and where it comes from: the user's own, else system_config, else the fallback. */
export function useExchangeRateInfo(): RateInfo {
  const { userProfile, systemConfig } = useSupabaseAuth();
  return rateInUse(
    userProfile?.exchange_rate,
    userProfile?.exchange_rate_updated_at,
    systemConfig?.exchange_rate_lbp_usd,
    systemConfig?.exchange_rate_lbp_usd_updated_at
  );
}

/** LBP-per-USD rate every conversion uses (the user's own rate when set). */
export function useExchangeRate(): number {
  return useExchangeRateInfo().rate;
}
