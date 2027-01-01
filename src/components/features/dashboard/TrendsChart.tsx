'use client';

import dynamic from 'next/dynamic';
import { BarChart3 } from 'lucide-react';
import Link from 'next/link';
import { ChartFigure } from '@/components/common/ChartFigure';
import { EmptyState } from '@/components/common/EmptyState';
import { formatCurrency } from '@/lib/utils/financial';
import { Skeleton } from '@/components/ui/skeleton';

// recharts loads on demand; the summary, legend and data table render right away.
const TrendsPlot = dynamic(() => import('./TrendsPlot'), {
  ssr: false,
  loading: () => <Skeleton className="h-full w-full" />,
});

interface TrendsChartProps {
  data: { week: string; spending: number; saving: number }[];
  currency: string;
}

const SPENDING_COLOR = 'var(--expense)';
const SAVING_COLOR = 'var(--chart-1)';

export function TrendsChart({ data, currency }: TrendsChartProps) {
  const validCurrency = currency || 'USD';
  const hasValues = data.some(d => d.spending > 0 || d.saving !== 0);

  if (data.length === 0 || !hasValues) {
    return (
      <EmptyState
        className="min-h-[280px] justify-center py-8"
        icon={BarChart3}
        title="No data yet"
        description="Weekly spending and money saved will appear here once you add transactions."
        action={
          <Link href="/transactions" className="inline-flex items-center min-h-11 md:min-h-0 text-sm font-semibold text-primary-text hover:underline">
            Add a transaction
          </Link>
        }
      />
    );
  }

  const summary = data
    .map(d => `${d.week}: spending ${formatCurrency(d.spending, validCurrency)}, saved ${formatCurrency(d.saving, validCurrency)}`)
    .join('; ');

  return (
    <ChartFigure
      label="Weekly spending and money saved"
      summary={summary}
      columns={['Week', 'Spending', 'Saved']}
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
          Saved
        </li>
      </ul>
      <div className="h-[240px] w-full sm:h-[300px]">
        <TrendsPlot data={data} currency={validCurrency} spendingColor={SPENDING_COLOR} savingColor={SAVING_COLOR} />
      </div>
    </ChartFigure>
  );
}
