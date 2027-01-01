'use client';

import { TrendingUp, TrendingDown, PiggyBank, DollarSign, HandCoins } from 'lucide-react';
import { FinancialNumber } from '@/components/common/FinancialNumber';
import { StatCard } from '@/components/common/StatCard';

interface SummaryCardsProps {
  totalIncome: number;
  totalSpending: number;
  totalSaving: number;
  /** income - spending */
  netAmount: number;
  /** saved / income in %, null when there is no income */
  savingsRate: number | null;
  currency: string;
  /** e.g. 'JANUARY 2027': the period the totals cover */
  periodLabel: string;
}

export function SummaryCards({
  totalIncome,
  totalSpending,
  totalSaving,
  netAmount,
  savingsRate,
  currency,
  periodLabel
}: SummaryCardsProps) {
  return (
    <div className="grid grid-cols-1 @lg:grid-cols-2 @4xl:grid-cols-4 gap-4 sm:gap-6 mb-6 sm:mb-8">
      <StatCard
        title="Total Income"
        value={<FinancialNumber amount={totalIncome} currency={currency} />}
        icon={HandCoins}
        iconColor="text-income"
        iconBgColor="bg-income/10"
        description={periodLabel}
      />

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
        icon={PiggyBank}
        iconColor="text-brand-success"
        iconBgColor="bg-brand-success/10"
        description={savingsRate === null ? 'NO INCOME YET' : `${savingsRate.toFixed(1)}% OF INCOME`}
      />

      <StatCard
        title="Net Amount"
        value={<FinancialNumber amount={netAmount} currency={currency} />}
        icon={netAmount >= 0 ? TrendingUp : DollarSign}
        iconColor="text-accent"
        iconBgColor="bg-accent/10"
        trend={{
          value: netAmount >= 0 ? 'LEFT' : 'OVERSPENT',
          isPositive: netAmount >= 0,
          label: 'Income − spending'
        }}
      />
    </div>
  );
}
