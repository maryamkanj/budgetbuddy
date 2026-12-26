'use client';

import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { BarChart3 } from 'lucide-react';
import Link from 'next/link';
import { ChartFigure } from '@/components/common/ChartFigure';
import { EmptyState } from '@/components/common/EmptyState';
import { formatCurrency, formatCurrencyCompact } from '@/lib/utils/financial';

interface TrendsChartProps {
  data: { week: string; spending: number; saving: number }[];
  currency: string;
}

const SPENDING_COLOR = 'var(--expense)';
const SAVING_COLOR = 'var(--chart-1)';

export function TrendsChart({ data, currency }: TrendsChartProps) {
  const validCurrency = currency || 'USD';
  const hasValues = data.some(d => d.spending > 0 || d.saving > 0);

  if (data.length === 0 || !hasValues) {
    return (
      <EmptyState
        className="min-h-[280px] justify-center py-8"
        icon={BarChart3}
        title="No data yet"
        description="Weekly spending and saving will appear here once you add transactions."
        action={
          <Link href="/transactions" className="inline-flex items-center min-h-11 md:min-h-0 text-sm font-semibold text-primary-text hover:underline">
            Add a transaction
          </Link>
        }
      />
    );
  }

  const summary = data
    .map(d => `${d.week}: spending ${formatCurrency(d.spending, validCurrency)}, saving ${formatCurrency(d.saving, validCurrency)}`)
    .join('; ');

  return (
    <ChartFigure
      label="Weekly spending and saving"
      summary={summary}
      columns={['Week', 'Spending', 'Saving']}
      rows={data.map(d => [d.week, formatCurrency(d.spending, validCurrency), formatCurrency(d.saving, validCurrency)])}
    >
      {/* Legend above the plot: swatch + label, in text ink */}
      <ul className="flex flex-wrap gap-4 text-xs text-foreground">
        <li className="flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-sm" style={{ backgroundColor: SPENDING_COLOR }} aria-hidden="true" />
          Spending
        </li>
        <li className="flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-sm" style={{ backgroundColor: SAVING_COLOR }} aria-hidden="true" />
          Saving
        </li>
      </ul>
      <div className="h-[240px] w-full sm:h-[300px]">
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
              tickFormatter={(v: number) => formatCurrencyCompact(v, validCurrency)}
              stroke="var(--muted-foreground)"
              tick={{ fill: 'var(--muted-foreground)', fontFamily: 'var(--font-mono)', fontSize: 11 }}
            />
            <Tooltip
              formatter={(value, name) => [
                <span key="val" className="font-mono text-foreground">{formatCurrency(Number(value), validCurrency)}</span>,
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
            <Bar dataKey="spending" name="Spending" fill={SPENDING_COLOR} radius={[4, 4, 0, 0]} isAnimationActive={false} />
            <Bar dataKey="saving" name="Saving" fill={SAVING_COLOR} radius={[4, 4, 0, 0]} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </ChartFigure>
  );
}
