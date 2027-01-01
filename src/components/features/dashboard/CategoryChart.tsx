'use client';

import dynamic from 'next/dynamic';
import { PieChart as PieIcon } from 'lucide-react';
import Link from 'next/link';
import { ChartFigure } from '@/components/common/ChartFigure';
import { EmptyState } from '@/components/common/EmptyState';
import { formatCurrency } from '@/lib/utils/financial';
import { Skeleton } from '@/components/ui/skeleton';
import type { CategorySlice } from './CategoryPlot';

// recharts loads on demand; the summary, legend and data table render right away.
const CategoryPlot = dynamic(() => import('./CategoryPlot'), {
  ssr: false,
  loading: () => <Skeleton className="mx-auto aspect-square h-full max-w-full rounded-full" />,
});

interface CategoryChartProps {
  data: { category: string; amount: number; percentage: number }[];
  currency: string;
  /** e.g. 'this month', 'all time' */
  periodName?: string;
}

/** Fixed order, never cycled: at most these many named slices, the rest fold into "Other". */
const COLORS = ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)', 'var(--chart-4)', 'var(--chart-5)'];
const OTHER_COLOR = 'var(--chart-other)';

type Slice = CategorySlice;

function toSlices(data: CategoryChartProps['data']): Slice[] {
  const sorted = [...data].sort((a, b) => b.amount - a.amount);
  const top = sorted.slice(0, COLORS.length).map((d, i) => ({
    name: d.category,
    value: d.amount,
    percentage: d.percentage,
    color: COLORS[i],
  }));
  const rest = sorted.slice(COLORS.length);
  if (rest.length === 0) return top;
  return [
    ...top,
    {
      name: 'Other',
      value: rest.reduce((sum, d) => sum + d.amount, 0),
      percentage: rest.reduce((sum, d) => sum + d.percentage, 0),
      color: OTHER_COLOR,
    },
  ];
}

export function CategoryChart({ data, currency, periodName = 'this month' }: CategoryChartProps) {
  if (data.length === 0) {
    return (
      <EmptyState
        className="min-h-[280px] justify-center py-8"
        icon={PieIcon}
        title="No data yet"
        description={`Your spending by category will appear here once you have spending in ${periodName === 'all time' ? 'any period' : periodName}.`}
        action={
          <Link href="/transactions" className="inline-flex items-center min-h-11 md:min-h-0 text-sm font-semibold text-primary-text hover:underline">
            Add a transaction
          </Link>
        }
      />
    );
  }

  const slices = toSlices(data);
  const summary = slices.map(s => `${s.name} ${s.percentage.toFixed(1)}%`).join(', ');

  return (
    <ChartFigure
      label={`Spending by category ${periodName}`}
      summary={summary}
      columns={['Category', 'Amount', 'Share']}
      rows={slices.map(s => [s.name, formatCurrency(s.value, currency), `${s.percentage.toFixed(1)}%`])}
    >
      <div className="h-[220px] w-full sm:h-[260px]">
        <CategoryPlot slices={slices} currency={currency} />
      </div>

      {/* Legend with values: identity never relies on colour alone */}
      <ul className="space-y-1.5 text-sm">
        {slices.map(s => (
          <li key={s.name} className="flex items-center gap-2">
            <span className="h-3 w-3 shrink-0 rounded-sm" style={{ backgroundColor: s.color }} aria-hidden="true" />
            <span className="min-w-0 flex-1 break-words text-foreground">{s.name}</span>
            <span className="font-mono text-muted-foreground">{formatCurrency(s.value, currency)}</span>
            <span className="w-14 text-right font-mono text-xs text-muted-foreground">{s.percentage.toFixed(1)}%</span>
          </li>
        ))}
      </ul>
    </ChartFigure>
  );
}
