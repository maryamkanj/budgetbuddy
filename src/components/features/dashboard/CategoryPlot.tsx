'use client';

import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from 'recharts';
import { formatCurrency } from '@/lib/utils/financial';

export type CategorySlice = {
  name: string;
  value: number;
  percentage: number;
  color: string;
};

/**
 * The recharts donut only. Kept in its own module so CategoryChart can load it
 * lazily: recharts stays out of the dashboard's initial bundle.
 */
export default function CategoryPlot({ slices, currency }: { slices: CategorySlice[]; currency: string }) {
  return (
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
  );
}
