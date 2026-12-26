'use client';

import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from 'recharts';
import { PieChart as PieIcon } from 'lucide-react';
import Link from 'next/link';
import { ChartFigure } from '@/components/common/ChartFigure';
import { EmptyState } from '@/components/common/EmptyState';
import { formatCurrency } from '@/lib/utils/financial';

interface CategoryChartProps {
  data: { category: string; amount: number; percentage: number }[];
  currency: string;
}

/** Fixed order, never cycled: at most these many named slices, the rest fold into "Other". */
const COLORS = ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)', 'var(--chart-4)', 'var(--chart-5)'];
const OTHER_COLOR = 'var(--chart-other)';

type Slice = {
  name: string;
  value: number;
  percentage: number;
  color: string;
};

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

export function CategoryChart({ data, currency }: CategoryChartProps) {
  if (data.length === 0) {
    return (
      <EmptyState
        className="min-h-[280px] justify-center py-8"
        icon={PieIcon}
        title="No data yet"
        description="Your spending by category will appear here once you add a transaction this month."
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
      label="Spending by category this month"
      summary={summary}
      columns={['Category', 'Amount', 'Share']}
      rows={slices.map(s => [s.name, formatCurrency(s.value, currency), `${s.percentage.toFixed(1)}%`])}
    >
      <div className="h-[220px] w-full sm:h-[260px]">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart accessibilityLayer>
            <Pie
              data={slices}
              dataKey="value"
              nameKey="name"
              cx="50%"
              cy="50%"
              innerRadius="55%"
              outerRadius="85%"
              paddingAngle={2}
              stroke="var(--card)"
              strokeWidth={2}
              isAnimationActive={false}
            >
              {slices.map(s => (
                <Cell key={s.name} fill={s.color} />
              ))}
            </Pie>
            <Tooltip
              formatter={(value, name) => [
                <span key="amount" className="font-mono text-foreground">{formatCurrency(Number(value), currency)}</span>,
                name,
              ]}
              contentStyle={{
                backgroundColor: 'var(--card)',
                borderColor: 'var(--border)',
                borderRadius: 'var(--radius)',
                fontFamily: 'var(--font-sans)',
              }}
              itemStyle={{ color: 'var(--foreground)' }}
            />
          </PieChart>
        </ResponsiveContainer>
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
