'use client';

import { DollarSign, TrendingUp, PieChart, BarChart3 } from 'lucide-react';
import { Database } from '@/types/database';
import { StatCard } from '@/components/common/StatCard';
import { formatCurrency } from '@/lib/utils/financial';
import { convertMoney, roundMoney, sumMoney, toNumber } from '@/lib/utils/money';
import { useExchangeRate } from '@/hooks/useExchangeRate';

type Salary = Database['public']['Tables']['salaries']['Row'];
type SalaryAllocation = Database['public']['Tables']['salary_allocations']['Row'];

interface SalarySummaryCardsProps {
  salaries: Salary[];
  salaryAllocations: SalaryAllocation[];
}

export function SalarySummaryCards({ 
  salaries, 
  salaryAllocations
}: SalarySummaryCardsProps) {
  const rate = useExchangeRate();
  const mainCurrency = salaries[0]?.currency as 'USD' | 'LBP' || 'USD';
  // Salaries may be in different currencies: total them in the main currency.
  const totalIncome = sumMoney(salaries.map(s => convertMoney(s.base_salary || 0, s.currency, mainCurrency, rate)));
  const avgSalary = salaries.length > 0 ? roundMoney(totalIncome / salaries.length, mainCurrency) : 0;

  // Calculate total allocated percentage across all allocations
  const totalAllocatedPercentage = sumMoney(salaryAllocations.map(alloc => toNumber(alloc.percentage)));

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6 mb-6 sm:mb-8">
      <StatCard
        title="Total Salaries"
        value={salaries.length}
        icon={DollarSign}
        iconColor="text-primary"
        iconBgColor="bg-primary/10"
      />
      
      <StatCard
        title="Total Income"
        value={formatCurrency(totalIncome, mainCurrency)}
        icon={TrendingUp}
        iconColor="text-accent"
        iconBgColor="bg-accent/10"
      />
      
      <StatCard
        title="Current Allocations"
        value={`${totalAllocatedPercentage.toFixed(1)}%`}
        icon={PieChart}
        iconColor="text-[var(--chart-3)]"
        iconBgColor="bg-muted/10"
      />
      
      <StatCard
        title="Avg. Salary"
        value={formatCurrency(avgSalary, mainCurrency)}
        icon={BarChart3}
        iconColor="text-muted-foreground"
        iconBgColor="bg-muted/10"
      />
    </div>
  );
}
