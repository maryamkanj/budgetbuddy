import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Wallet } from 'lucide-react';
import { formatCurrency } from '@/lib/utils/financial';
import type { WalletSpending } from '@/lib/utils/reportData';

/** Which wallets the year's spending came out of (transfers are not spending). */
export function WalletSpendingCard({ wallets, year }: { wallets: WalletSpending[]; year: string }) {
  const top = wallets[0]?.spentUsd ?? 0;
  return (
    <Card className="border-0 shadow-sm">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Wallet className="h-5 w-5 text-primary-text" />
          Spending by Wallet
        </CardTitle>
        <CardDescription>Where the {year} spending came from (money moved between wallets is not counted)</CardDescription>
      </CardHeader>
      <CardContent>
        {wallets.length === 0 ? (
          <p className="text-sm text-muted-foreground">No spending in {year}.</p>
        ) : (
          <ul className="space-y-4" aria-label="Spending by wallet">
            {wallets.map((w, i) => (
              <li key={`${w.wallet}-${i}`} data-testid="wallet-spending">
                <div className="flex flex-wrap items-center justify-between gap-x-3 mb-1 text-sm">
                  <span className="font-medium [overflow-wrap:anywhere]">{w.wallet}</span>
                  <span className="text-muted-foreground font-mono">
                    {formatCurrency(w.spent, w.currency)}
                    {w.currency !== 'USD' && <span className="ml-1">(≈ {formatCurrency(w.spentUsd, 'USD')})</span>}
                  </span>
                </div>
                <div className="w-full bg-secondary rounded-full h-2" aria-hidden="true">
                  <div className="h-full bg-primary rounded-full" style={{ width: `${top > 0 ? Math.max(2, (w.spentUsd / top) * 100) : 0}%` }} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
