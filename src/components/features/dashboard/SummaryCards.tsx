'use client';

import { TrendingUp, TrendingDown, PiggyBank, DollarSign } from 'lucide-react';
import { FinancialNumber } from '@/components/common/FinancialNumber';
import { StatCard } from '@/components/common/StatCard';

interface SummaryCardsProps {
  totalSpending: number;
  totalSaving: number;
  netAmount: number;
  currency: string;
  activeGoals: number;
  /** e.g. 'JANUARY 2027': the month the totals cover */
  periodLabel: string;
}

export function SummaryCards({
  totalSpending,
  totalSaving,
  netAmount,
  currency,
  activeGoals,
  periodLabel
}: SummaryCardsProps) {
  return (
    <div className="grid grid-cols-1 @lg:grid-cols-2 @4xl:grid-cols-4 gap-4 sm:gap-6 mb-6 sm:mb-8">
      <StatCard
        title="Total Spending"
        value={<FinancialNumber amount={-Math.abs(totalSpending)} currency={currency} showSign={false} />}
        icon={TrendingDown}
        iconColor="text-destructive"
        iconBgColor="bg-destructive/10"
        description={periodLabel}
      />

      <StatCard
        title="Total Saving"
        value={<FinancialNumber amount={totalSaving} currency={currency} />}
        icon={TrendingUp}
        iconColor="text-brand-success"
        iconBgColor="bg-brand-success/10"
        description={periodLabel}
      />

      <StatCard
        title="Net Amount"
        value={<FinancialNumber amount={netAmount} currency={currency} />}
        icon={DollarSign}
        iconColor="text-accent"
        iconBgColor="bg-accent/10"
        trend={{
          value: netAmount >= 0 ? 'SAVED' : 'OVERSPENT',
          isPositive: netAmount >= 0,
          label: 'Net Difference'
        }}
      />

      <StatCard
        title="Active Goals"
        value={activeGoals}
        icon={PiggyBank}
        iconColor="text-accent"
        iconBgColor="bg-accent/10"
        description="IN PROGRESS"
      />
    </div>
  );
}