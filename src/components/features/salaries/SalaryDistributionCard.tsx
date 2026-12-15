'use client';

import React from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { BarChart3 } from 'lucide-react';
import { Database } from '@/types/database';
import { formatCurrency } from '@/lib/utils/financial';
import { convertMoney, safeRatioPct, sumMoney } from '@/lib/utils/money';
import { useExchangeRate } from '@/hooks/useExchangeRate';

type Salary = Database['public']['Tables']['salaries']['Row'];
type SalaryAllocation = Database['public']['Tables']['salary_allocations']['Row'];

interface SalaryDistributionCardProps {
  salaries: Salary[];
  salaryAllocations: SalaryAllocation[];
}

export function SalaryDistributionCard({ 
  salaries, 
  salaryAllocations
}: SalaryDistributionCardProps) {
  const rate = useExchangeRate();
  // Salaries may be in different currencies: compare shares in USD.
  const toUsd = (s: { base_salary: number; currency: 'USD' | 'LBP' }) => convertMoney(s.base_salary || 0, s.currency, 'USD', rate);
  const totalIncome = sumMoney(salaries.map(toUsd));

  return (
    <Card className="border-0 shadow-sm">
      <CardHeader className="pb-4">
        <CardTitle className="text-xl flex items-center gap-2">
          <BarChart3 className="h-5 w-5 text-primary-text" />
          Salary Distribution
        </CardTitle>
        <CardDescription className="text-sm text-muted-foreground mt-1">
          Visual breakdown of your income sources
        </CardDescription>
      </CardHeader>
      <CardContent className="pt-0">
        <div className="space-y-4">
          {salaries.map((salary) => {
            const percentage = safeRatioPct(toUsd(salary), totalIncome);
            const salaryAllocs = salaryAllocations.filter(sa => sa.salary_id === salary.id);
            const allocatedPercentage = sumMoney(salaryAllocs.map(alloc => alloc.percentage));
            
            return (
              <div key={salary.id} className="space-y-2">
                <div className="flex justify-between items-center">
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-foreground truncate">
                      {salary.salary_name || 'Unnamed Salary'}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {salary.company_name && `${salary.company_name} • `}
                      {formatCurrency(salary.base_salary || 0, salary.currency as 'USD' | 'LBP')} • {percentage.toFixed(1)}% of total
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-medium text-foreground">
                      {allocatedPercentage.toFixed(1)}% allocated
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {salaryAllocs.length} categories
                    </p>
                  </div>
                </div>
                <div className="w-full bg-secondary rounded-full h-2">
                  <div 
                    className="bg-primary h-2 rounded-full transition-all duration-300"
                    style={{ width: `${allocatedPercentage}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}
