'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { PERIODS, PERIOD_NAME, type Period } from '@/lib/utils/periods';
import { cn } from '@/lib/utils';

/**
 * Chooses the period the total cards cover. It is a set of links (?period=...),
 * so the server computes the totals and the choice survives refresh and Back.
 * Other params (e.g. transaction filters) are kept.
 */
export function PeriodSwitch({ value, className }: { value: Period; className?: string }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const hrefFor = (p: Period) => {
    const params = new URLSearchParams(searchParams.toString());
    if (p === 'month') params.delete('period');
    else params.set('period', p);
    const query = params.toString();
    return query ? `${pathname}?${query}` : pathname;
  };

  return (
    <nav aria-label="Period for the totals" className={cn('flex flex-wrap gap-1 rounded-xl border border-border bg-card/40 p-1 w-fit max-w-full', className)}>
      {PERIODS.map((p) => {
        const active = p === value;
        return (
          <Link
            key={p}
            href={hrefFor(p)}
            aria-current={active ? 'page' : undefined}
            scroll={false}
            className={cn(
              'inline-flex min-h-11 md:min-h-9 items-center rounded-lg px-3 text-sm font-semibold transition-colors',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              active ? 'bg-primary text-primary-foreground shadow-sm' : 'text-muted-foreground hover:bg-foreground/5 hover:text-foreground'
            )}
          >
            {PERIOD_NAME[p]}
          </Link>
        );
      })}
    </nav>
  );
}
