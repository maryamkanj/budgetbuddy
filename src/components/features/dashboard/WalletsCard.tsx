'use client';

import Link from 'next/link';
import { Plus, Wallet as WalletIcon } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { formatCurrency } from '@/lib/utils/financial';
import type { Currency } from '@/lib/utils/money';
import { totalInCurrency, type WalletWithBalance } from '@/lib/utils/wallets';
import { WALLET_KIND_ICON } from '@/components/features/wallets/WalletsClient';
import { cn } from '@/lib/utils';

/** What is left in each wallet now, and the total in the profile currency. */
export function WalletsCard({ wallets, currency, rate }: { wallets: WalletWithBalance[]; currency: Currency; rate: number }) {
  const active = wallets.filter(w => w.archived_at === null);
  const total = totalInCurrency(active, currency, rate);

  return (
    <Card className="border-border shadow-sm" data-testid="dashboard-wallets">
      <CardHeader className="flex flex-row items-center justify-between pb-2">
        <CardTitle className="flex items-center gap-2">
          <WalletIcon className="h-5 w-5 text-primary-text" aria-hidden="true" />
          Wallets
        </CardTitle>
        <Link href="/wallets" className="inline-flex items-center min-h-11 md:min-h-0 text-sm text-primary-text hover:underline font-medium">
          Manage
        </Link>
      </CardHeader>
      <CardContent>
        {active.length === 0 ? (
          <div className="space-y-3 text-center">
            <p className="text-sm text-muted-foreground">Add your salary account, cash and savings to see what is left in each.</p>
            <Button asChild className="w-full rounded-xl font-bold">
              <Link href="/wallets">
                <Plus className="h-4 w-4 mr-2" aria-hidden="true" />
                Add a wallet
              </Link>
            </Button>
          </div>
        ) : (
          <div className="space-y-3">
            <ul className="space-y-2">
              {active.map(w => {
                const Icon = WALLET_KIND_ICON[w.kind];
                return (
                  <li key={w.id} className="flex items-center justify-between gap-3">
                    <span className="flex min-w-0 items-center gap-2 text-sm">
                      <Icon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                      <span className="truncate">{w.name}</span>
                    </span>
                    <span className={cn('shrink-0 font-mono text-sm font-bold', w.balance < 0 ? 'text-destructive' : 'text-foreground')}>
                      {formatCurrency(w.balance, w.currency)}
                    </span>
                  </li>
                );
              })}
            </ul>
            <div className="flex items-center justify-between gap-3 border-t border-border pt-3">
              <span className="text-sm text-muted-foreground">Total ({currency})</span>
              <span className={cn('font-mono font-bold', total < 0 ? 'text-destructive' : 'text-primary-text')} data-testid="wallets-total">
                {formatCurrency(total, currency)}
              </span>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
