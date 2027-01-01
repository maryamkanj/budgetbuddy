'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { ArrowLeftRight, RotateCcw, Save } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useSupabaseAuth } from '@/providers/SupabaseAuthProvider';
import { useExchangeRateInfo } from '@/hooks/useExchangeRate';
import { formatChangedAt, formatRate, rateInUse, MAX_USER_RATE, MIN_USER_RATE } from '@/lib/utils/exchangeRate';
import { userExchangeRateSchema } from '@/lib/validation/auth';

/** The user's own LBP-per-USD rate (users.exchange_rate), or the default one. */
export function ExchangeRateCard() {
  const { userProfile, systemConfig, updateProfile } = useSupabaseAuth();
  const info = useExchangeRateInfo();
  const defaultRate = rateInUse(null, null, systemConfig?.exchange_rate_lbp_usd, null).rate;
  const hasOwn = info.source === 'own';

  const [value, setValue] = useState(hasOwn ? String(info.rate) : '');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const save = async (rate: number | null) => {
    setSaving(true);
    const { error: saveError } = await updateProfile({ exchange_rate: rate });
    setSaving(false);
    if (saveError) {
      toast.error(saveError);
      return;
    }
    if (rate === null) setValue('');
    toast.success(rate === null ? 'Using the default rate' : 'Exchange rate saved');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = userExchangeRateSchema.safeParse(Number(value.replace(/,/g, '')));
    if (value.trim() === '' || !parsed.success) {
      setError(value.trim() === '' ? 'Enter a rate' : parsed.error?.issues[0]?.message ?? 'Enter a valid rate');
      return;
    }
    setError(null);
    await save(parsed.data);
  };

  const changed = formatChangedAt(info.changedAt, userProfile?.timezone);

  return (
    <Card className="border-foreground/10 bg-card/50 backdrop-blur-md">
      <CardHeader className="pb-4 sm:pb-6">
        <CardTitle className="flex items-center gap-3 text-lg sm:text-xl">
          <ArrowLeftRight className="h-5 w-5 text-brand-blue" aria-hidden="true" />
          Exchange Rate
        </CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <p className="text-sm text-muted-foreground" data-testid="settings-rate-in-use">
            In use: <span className="font-mono font-semibold text-foreground">{formatRate(info.rate)} LBP</span> per $1
            {hasOwn ? ' (your own rate' : ' (the default rate'}
            {changed ? `, changed ${changed})` : ')'}
          </p>
          <div className="space-y-2">
            <Label htmlFor="exchange_rate">Your rate (LBP per $1)</Label>
            <Input
              id="exchange_rate"
              inputMode="decimal"
              placeholder={`Default: ${formatRate(defaultRate)}`}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              aria-invalid={!!error}
              aria-describedby="exchange_rate_hint"
            />
            {error ? (
              <p className="text-xs text-destructive">{error}</p>
            ) : (
              <p id="exchange_rate_hint" className="text-xs text-muted-foreground">
                Used for every total and chart. Between {formatRate(MIN_USER_RATE)} and {formatRate(MAX_USER_RATE)}. Past transfers keep the rate they were made at.
              </p>
            )}
          </div>
          <div className="flex flex-col sm:flex-row gap-3">
            <Button type="submit" disabled={saving}>
              <Save className="h-4 w-4 mr-2" aria-hidden="true" />
              {saving ? 'Saving...' : 'Save rate'}
            </Button>
            {hasOwn && (
              <Button type="button" variant="ghost" disabled={saving} onClick={() => save(null)} className="border border-foreground/10">
                <RotateCcw className="h-4 w-4 mr-2" aria-hidden="true" />
                Use the default rate
              </Button>
            )}
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
