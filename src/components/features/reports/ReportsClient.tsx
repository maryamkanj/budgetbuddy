'use client';

import { useState, useMemo } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import { TrendingUp, TrendingDown, DollarSign, Download, Target, FileText, Calendar, HandCoins, PiggyBank } from 'lucide-react';
import { useSupabaseAuth } from '@/providers/SupabaseAuthProvider';
import { Database } from '@/types/database';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { formatCurrency } from '@/lib/utils/financial';
import { AggregateRow, summarizeTotals } from '@/lib/utils/aggregates';
import { categoryTrends, categoryTrendsCsv, monthlyReportCsv, monthlyReports, walletSpending } from '@/lib/utils/reportData';
import type { WalletSpendingRow } from '@/lib/actions/reports';
import { downloadFile } from '@/lib/utils/download';
import { useExchangeRate } from '@/hooks/useExchangeRate';
import { PageHeader } from '@/components/layout/PageHeader';
import { PageContainer } from '@/components/layout/PageContainer';
import { StatCard } from '@/components/common/StatCard';
import { MonthlyBreakdown } from './MonthlyBreakdown';
import { CategoryTrends } from './CategoryTrends';
import { WalletSpendingCard } from './WalletSpendingCard';
import { GoalAchievement } from './GoalAchievement';
import { ExportOptions } from './ExportOptions';
import { exportAnnualPdf } from './annualPdf';

type Goal = Database['public']['Tables']['goals']['Row'];

interface ReportsClientProps {
  /** Monthly sums for the selected year (server aggregates, native currencies). */
  yearRows: AggregateRow[];
  /** Monthly sums for the two months compared in Category Trends. */
  trendRows: AggregateRow[];
  /** First day of the compared months (YYYY-MM-01). */
  trendMonths: { current: string; previous: string };
  /** Spending per wallet over the year (native sums) */
  walletRows: WalletSpendingRow[];
  initialGoals: Goal[];
  year: string;
}

export function ReportsClient({ yearRows, trendRows, trendMonths, walletRows, initialGoals, year }: ReportsClientProps) {
  const { userProfile } = useSupabaseAuth();
  const router = useRouter();
  const rate = useExchangeRate();
  const searchParams = useSearchParams();

  const [selectedYear, setSelectedYear] = useState(year);

  // Current year and the two before it, plus the viewed year if it is older (from the URL).
  const currentYear = new Date().getFullYear();
  const yearOptions = [...new Set([0, 1, 2].map(i => String(currentYear - i)).concat(year))].sort().reverse();

  const handleYearChange = (newYear: string) => {
    setSelectedYear(newYear);
    const params = new URLSearchParams(searchParams);
    params.set('year', newYear);
    router.push(`/reports?${params.toString()}`);
  };

  // Reports are shown in USD: each currency group is converted once at the current rate.
  const reports = useMemo(() => monthlyReports(yearRows, year, rate), [yearRows, year, rate]);
  const trends = useMemo(() => categoryTrends(trendRows, trendMonths, rate), [trendRows, trendMonths, rate]);
  const wallets = useMemo(() => walletSpending(walletRows, rate), [walletRows, rate]);
  const yearGoals = initialGoals.filter(g => g.deadline?.startsWith(`${year}-`));

  const totals = summarizeTotals(yearRows, 'USD', rate);
  const summary = {
    income: totals.totalIncome,
    spent: totals.totalSpending,
    saved: totals.totalSaving,
    net: totals.netAmount,
    savingsRate: totals.savingsRate,
  };
  const completedGoals = yearGoals.filter(g => g.status === 'Completed').length;

  const exportMonthlyCSV = () => {
    downloadFile(monthlyReportCsv(reports, wallets), `monthly-report-${year}.csv`, 'text/csv');
    toast.success('Monthly report exported as CSV');
  };

  const exportCategoryCSV = () => {
    downloadFile(categoryTrendsCsv(trends), `category-analysis-${year}.csv`, 'text/csv');
    toast.success('Category analysis exported as CSV');
  };

  const exportAnnualPDF = async () => {
    try {
      await exportAnnualPdf({ year, userName: userProfile?.name, summary, completedGoals, reports, wallets, trends });
      toast.success('Annual summary exported as PDF');
    } catch (err) {
      console.error('PDF export failed:', err);
      toast.error('Could not create the PDF');
    }
  };

  return (
    <div className="min-h-dvh bg-background">
      <PageContainer>
        <PageHeader
          title="Reports & Insights"
          description={`Comprehensive financial reports and analytics for ${year}`}
          action={
            <div className="flex gap-2 flex-wrap sm:justify-end">
              <Select value={selectedYear} onValueChange={handleYearChange}>
                <SelectTrigger className="w-32 bg-background border-border rounded-xl">
                  <Calendar className="h-4 w-4 mr-2 text-primary-text" />
                  <SelectValue placeholder="Select year" />
                </SelectTrigger>
                <SelectContent className="bg-background border-border rounded-xl">
                  {yearOptions.map(y => (
                    <SelectItem key={y} value={y}>{y}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button variant="outline" onClick={exportMonthlyCSV} className="h-11 rounded-xl border-border">
                <Download className="h-4 w-4 mr-2 text-primary-text" />
                Export CSV
              </Button>
              <Button variant="outline" onClick={exportAnnualPDF} className="h-11 rounded-xl border-border">
                <FileText className="h-4 w-4 mr-2 text-primary-text" />
                Export PDF
              </Button>
            </div>
          }
        />

        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,12rem),1fr))] gap-4 sm:gap-6">
          <StatCard
            title="Total Income"
            value={formatCurrency(summary.income, 'USD')}
            icon={HandCoins}
            iconColor="text-income"
            iconBgColor="bg-income/10"
          />

          <StatCard
            title="Total Spent"
            value={formatCurrency(summary.spent, 'USD')}
            icon={TrendingDown}
            iconColor="text-expense"
            iconBgColor="bg-expense/10"
          />

          <StatCard
            title="Total Saved"
            value={formatCurrency(summary.saved, 'USD')}
            icon={PiggyBank}
            iconColor="text-income"
            iconBgColor="bg-income/10"
          />

          <StatCard
            title="Net Difference"
            value={formatCurrency(summary.net, 'USD')}
            icon={DollarSign}
            iconColor="text-primary-text"
            iconBgColor="bg-primary/10"
            trend={{
              value: summary.net >= 0 ? 'LEFT' : 'OVERSPENT',
              isPositive: summary.net >= 0,
              label: 'Income − spending'
            }}
          />

          <StatCard
            title="Savings Rate"
            value={summary.savingsRate === null ? '—' : `${summary.savingsRate.toFixed(1)}%`}
            icon={TrendingUp}
            iconColor="text-primary-text"
            iconBgColor="bg-primary/10"
            description={summary.savingsRate === null ? 'NO INCOME RECORDED' : 'SAVED / INCOME'}
          />

          <StatCard
            title="Goals Achieved"
            value={completedGoals}
            icon={Target}
            iconColor="text-warning"
            iconBgColor="bg-warning/10"
          />
        </div>

        <MonthlyBreakdown reports={reports} />

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <CategoryTrends trends={trends} />
          <WalletSpendingCard wallets={wallets} year={year} />
        </div>

        <GoalAchievement yearGoals={yearGoals} year={year} rate={rate} />

        <ExportOptions onMonthlyCsv={exportMonthlyCSV} onAnnualPdf={exportAnnualPDF} onCategoryCsv={exportCategoryCSV} />
      </PageContainer>
    </div>
  );
}
