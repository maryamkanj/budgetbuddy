'use client';

import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { formatCurrency, formatCurrencyCompact } from '@/lib/utils/financial';

export interface TrendsPlotProps {
  data: { week: string; spending: number; saving: number }[];
  currency: string;
  spendingColor: string;
  savingColor: string;
}

/**
 * The recharts bar chart only. Kept in its own module so TrendsChart can load
 * it lazily: recharts stays out of the dashboard's initial bundle.
 */
export default function TrendsPlot({ data, currency, spendingColor, savingColor }: TrendsPlotProps) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} accessibilityLayer>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--border-strong)" strokeOpacity={0.25} vertical={false} />
        <XAxis
          dataKey="week"
          stroke="var(--muted-foreground)"
          tick={{ fill: 'var(--muted-foreground)', fontFamily: 'var(--font-sans)', fontSize: 12 }}
          interval="preserveStartEnd"
          minTickGap={8}
        />
        <YAxis
          width={56}
          tickFormatter={(v: number) => formatCurrencyCompact(v, currency)}
          stroke="var(--muted-foreground)"
          tick={{ fill: 'var(--muted-foreground)', fontFamily: 'var(--font-mono)', fontSize: 11 }}
        />
        <Tooltip
          formatter={(value, name) => [
            <span key="val" className="font-mono text-foreground">{formatCurrency(Number(value), currency)}</span>,
            name,
          ]}
          contentStyle={{
            backgroundColor: 'var(--card)',
            borderColor: 'var(--border)',
            borderRadius: 'var(--radius)',
            fontFamily: 'var(--font-sans)',
          }}
          itemStyle={{ color: 'var(--foreground)' }}
          cursor={{ fill: 'var(--secondary)', opacity: 0.2 }}
        />
        <Bar dataKey="spending" name="Spending" fill={spendingColor} radius={[4, 4, 0, 0]} isAnimationActive={false} />
        <Bar dataKey="saving" name="Saving" fill={savingColor} radius={[4, 4, 0, 0]} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  );
}
