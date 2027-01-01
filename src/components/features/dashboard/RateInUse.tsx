'use client';

import Link from 'next/link';
import { useExchangeRateInfo } from '@/hooks/useExchangeRate';
import { useSupabaseAuth } from '@/providers/SupabaseAuthProvider';
import { formatChangedAt, formatRate } from '@/lib/utils/exchangeRate';

const SOURCE_TEXT = { own: 'your own', global: 'default rate', fallback: 'default rate' } as const;

/** The LBP-per-USD rate the totals are converted with, and when it last changed. */
export function RateInUse() {
  const info = useExchangeRateInfo();
  const { userProfile } = useSupabaseAuth();
  const changed = formatChangedAt(info.changedAt, userProfile?.timezone);
  const verb = info.source === 'own' ? 'changed' : 'updated';

  return (
    <p className="-mt-4 text-xs text-muted-foreground" data-testid="rate-in-use">
      Rate: <span className="font-mono font-semibold text-foreground">{formatRate(info.rate)} LBP</span> per $1
      {' · '}{SOURCE_TEXT[info.source]}{changed ? `, ${verb} ${changed}` : ''}
      {' · '}
      <Link href="/settings" className="text-primary-text hover:underline font-medium">Change</Link>
    </p>
  );
}
