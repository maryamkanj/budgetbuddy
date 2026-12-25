'use client';

import { useState, useMemo } from 'react';
import { useSupabaseAuth } from '@/providers/SupabaseAuthProvider';
import { Database } from '@/types/database';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Progress } from '@/components/ui/progress';
import {
  TrendingUp,
  TrendingDown,
  DollarSign,
  Download,
  Target,
  PieChart,
  BarChart3,
  FileText,
  ArrowUpRight,
  ArrowDownRight,
  Minus,
  Calendar
} from 'lucide-react';
import { toast } from 'sonner';
import { formatCurrency } from '@/lib/utils/financial';
import { convertMoney, safeRatioPct, sumMoney } from '@/lib/utils/money';
import { AggregateRow, bucketSeries, rowsInBucket, spendingByCategory, summarizeTotals } from '@/lib/utils/aggregates';
import { useExchangeRate } from '@/hooks/useExchangeRate';
import { PageHeader } from '@/components/layout/PageHeader';
import { PageContainer } from '@/components/layout/PageContainer';
import { StatCard } from '@/components/common/StatCard';
import { useRouter, useSearchParams } from 'next/navigation';
import { sanitizeText, csvCell } from '@/lib/utils/exportSafe';
import { getGoalEffectiveStatus } from '@/lib/utils/goals';

type Goal = Database['public']['Tables']['goals']['Row'];

interface MonthlyReport {
  month: string;
  income: number;
  expenses: number;
  savings: number;
  savingsRate: number;
}

interface CategoryTrend {
  category: string;
  current: number;
  previous: number;
  change: number;
  changePercent: number;
}

interface ReportsClientProps {
  /** Monthly sums for the selected year (server aggregates, native currencies). */
  yearRows: AggregateRow[];
  /** Monthly sums for the two months compared in Category Trends. */
  trendRows: AggregateRow[];
  /** First day of the compared months (YYYY-MM-01). */
  trendMonths: { current: string; previous: string };
  initialGoals: Goal[];
  year: string;
}

export function ReportsClient({ yearRows, trendRows, trendMonths, initialGoals, year }: ReportsClientProps) {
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
  const goals = initialGoals;

  const monthlyReports = useMemo((): MonthlyReport[] => {
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const starts = months.map((_, i) => `${year}-${String(i + 1).padStart(2, '0')}-01`);

    return bucketSeries(yearRows, starts, 'USD', rate).map((b, i) => {
      const income = b.saving;
      const expenses = b.spending;
      const savings = sumMoney([income, -expenses]);
      return {
        month: months[i],
        income,
        expenses,
        savings,
        savingsRate: safeRatioPct(savings, income)
      };
    });
  }, [yearRows, year, rate]);

  // Spending only: current reference month vs the month before it.
  const categoryTrends = useMemo((): CategoryTrend[] => {
    const current = spendingByCategory(rowsInBucket(trendRows, trendMonths.current), 'USD', rate);
    const previous = spendingByCategory(rowsInBucket(trendRows, trendMonths.previous), 'USD', rate);
    const prevMap = new Map(previous.map(c => [c.category, c.amount]));
    const categories = Array.from(new Set([...current.map(c => c.category), ...previous.map(c => c.category)]));

    return categories.map((category: string) => {
      const cur = current.find(c => c.category === category)?.amount ?? 0;
      const prev = prevMap.get(category) ?? 0;
      const change = sumMoney([cur, -prev]);
      return {
        category,
        current: cur,
        previous: prev,
        change,
        changePercent: safeRatioPct(change, prev)
      };
    }).sort((a, b) => b.current - a.current);
  }, [trendRows, trendMonths, rate]);

  const yearlySummary = useMemo(() => {
    const totals = summarizeTotals(yearRows, 'USD', rate);
    const income = totals.totalSaving;
    const expenses = totals.totalSpending;
    const savings = sumMoney([income, -expenses]);
    const savingsRate = safeRatioPct(savings, income);

    const completedGoals = goals.filter((g: Goal) =>
      g.status === 'Completed' &&
      new Date(g.deadline || '').getFullYear().toString() === selectedYear
    ).length;

    return { income, expenses, savings, savingsRate, completedGoals };
  }, [yearRows, goals, selectedYear, rate]);

  const downloadFile = (content: string, fileName: string, contentType: string) => {
    const blob = new Blob([content], { type: contentType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.click();
    URL.revokeObjectURL(url);
  };

  const exportMonthlyCSV = () => {
    const headers = ['Month', 'Income (USD)', 'Expenses (USD)', 'Savings (USD)', 'Savings Rate (%)'];
    const rows = monthlyReports.map(r => [
      csvCell(r.month),
      r.income.toString(),
      r.expenses.toString(),
      r.savings.toString(),
      r.savingsRate.toFixed(2)
    ]);

    const csvContent = [headers, ...rows].map(e => e.join(',')).join('\n');
    downloadFile(csvContent, `monthly-report-${selectedYear}.csv`, 'text/csv');
    toast.success('Monthly report exported as CSV');
  };

  const exportCategoryCSV = () => {
    const headers = ['Category', 'Current Period (USD)', 'Previous Period (USD)', 'Change (USD)', 'Change (%)'];
    const rows = categoryTrends.map(t => [
      csvCell(t.category),
      t.current.toString(),
      t.previous.toString(),
      t.change.toString(),
      t.changePercent.toFixed(2)
    ]);

    const csvContent = [headers, ...rows].map(e => e.join(',')).join('\n');
    downloadFile(csvContent, `category-analysis-${selectedYear}.csv`, 'text/csv');
    toast.success('Category analysis exported as CSV');
  };

  const exportAnnualPDF = async () => {
    const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([
      import('jspdf'),
      import('jspdf-autotable'),
    ]);
    const doc = new jsPDF();

    doc.setFontSize(22);
    doc.setTextColor(0, 0, 0);
    doc.text(`Annual Financial Summary - ${selectedYear}`, 14, 22);
    doc.setFontSize(10);
    doc.setTextColor(100, 100, 100);
    doc.text(`User: ${sanitizeText(userProfile?.name, 60) || 'BudgetBuddy User'}`, 14, 30);
    doc.text(`Exported on: ${new Date().toLocaleDateString()}`, 14, 35);

    doc.setFontSize(14);
    doc.setTextColor(0, 0, 0);
    doc.text('Performance Summary', 14, 48);

    doc.setFontSize(11);
    doc.text(`Total Annual Income: ${formatCurrency(yearlySummary.income, 'USD')}`, 14, 56);
    doc.text(`Total Annual Expenses: ${formatCurrency(yearlySummary.expenses, 'USD')}`, 14, 62);
    doc.text(`Net Annual Savings: ${formatCurrency(yearlySummary.savings, 'USD')}`, 14, 68);
    doc.text(`Overall Savings Rate: ${yearlySummary.savingsRate.toFixed(1)}%`, 14, 74);
    doc.text(`Financial Goals Completed: ${yearlySummary.completedGoals}`, 14, 80);

    doc.setFontSize(14);
    doc.text('Monthly Breakdown', 14, 95);

    autoTable(doc, {
      startY: 100,
      head: [['Month', 'Income', 'Expenses', 'Savings', 'Rate']],
      body: monthlyReports.map(r => [
        sanitizeText(r.month, 20),
        formatCurrency(r.income, 'USD'),
        formatCurrency(r.expenses, 'USD'),
        formatCurrency(r.savings, 'USD'),
        `${r.savingsRate.toFixed(1)}%`
      ]),
      theme: 'grid',
      headStyles: { fillColor: [126, 34, 206] },
    });

    doc.save(`budgetbuddy-annual-summary-${selectedYear}.pdf`);
    toast.success('Annual summary exported as PDF');
  };

  return (
    <div className="min-h-dvh bg-background">
      <PageContainer>
        <PageHeader
          title="Reports & Insights"
          description={`Comprehensive financial reports and analytics for ${selectedYear}`}
          action={
            <div className="flex gap-2 flex-wrap sm:justify-end">
              <Select value={selectedYear} onValueChange={handleYearChange}>
                <SelectTrigger className="w-32 bg-background border-border h-11 rounded-xl">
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
            value={formatCurrency(yearlySummary.income, 'USD')}
            icon={TrendingUp}
            iconColor="text-income"
            iconBgColor="bg-income/10"
          />

          <StatCard
            title="Total Expenses"
            value={formatCurrency(yearlySummary.expenses, 'USD')}
            icon={TrendingDown}
            iconColor="text-expense"
            iconBgColor="bg-expense/10"
          />

          <StatCard
            title="Net Savings"
            value={formatCurrency(yearlySummary.savings, 'USD')}
            icon={DollarSign}
            iconColor="text-primary-text"
            iconBgColor="bg-primary/10"
            trend={{
              value: yearlySummary.savings >= 0 ? 'SAVED' : 'OVERSPENT',
              isPositive: yearlySummary.savings >= 0
            }}
          />

          <StatCard
            title="Savings Rate"
            value={`${yearlySummary.savingsRate.toFixed(1)}%`}
            icon={Target}
            iconColor="text-primary-text"
            iconBgColor="bg-primary/10"
          />

          <StatCard
            title="Goals Achieved"
            value={yearlySummary.completedGoals}
            icon={Target}
            iconColor="text-warning"
            iconBgColor="bg-warning/10"
          />
        </div>

        <Card className="border-0 shadow-sm">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <BarChart3 className="h-5 w-5 text-primary-text" />
              Monthly Breakdown
            </CardTitle>
            <CardDescription>
              Month-by-month income, expenses, and savings analysis
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              {monthlyReports.map((report) => (
                <div key={report.month} className="flex items-center justify-between p-4 bg-secondary/50 rounded-lg">
                  <div className="flex-1">
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mb-2">
                      <span className="font-medium text-sm w-12">{report.month}</span>
                      <div className="flex-1 min-w-0 basis-40 grid grid-cols-[repeat(auto-fit,minmax(min(100%,8rem),1fr))] gap-x-4 gap-y-1 text-sm">
                        <div>
                          <span className="text-muted-foreground">Income: </span>
                          <span className="font-medium text-income">{formatCurrency(report.income, 'USD')}</span>
                        </div>
                        <div>
                          <span className="text-muted-foreground">Expenses: </span>
                          <span className="font-medium text-expense">{formatCurrency(report.expenses, 'USD')}</span>
                        </div>
                        <div>
                          <span className="text-muted-foreground">Savings: </span>
                          <span className={`font-medium ${report.savings >= 0 ? 'text-income' : 'text-expense'}`}>
                            {formatCurrency(report.savings, 'USD')}
                          </span>
                        </div>
                      </div>
                    </div>
                    <div className="sm:ml-12">
                      <div className="w-full bg-secondary rounded-full h-2">
                        <Progress
                          value={Math.max(0, Math.min(100, report.savingsRate))}
                          className="h-2"
                        />
                      </div>
                      <span className="text-xs text-muted-foreground mt-1">
                        {report.savingsRate.toFixed(1)}% savings rate
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card className="border-0 shadow-sm">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <PieChart className="h-5 w-5 text-primary-text" />
                Category Trends
              </CardTitle>
              <CardDescription>
                Month-over-month spending changes by category
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                {categoryTrends.slice(0, 8).map((trend) => (
                  <div key={trend.category} className="flex items-center justify-between">
                    <div className="flex-1">
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-sm font-medium">{trend.category}</span>
                        <div className="flex items-center gap-2">
                          <span className="text-sm text-muted-foreground">
                            {formatCurrency(trend.current, 'USD')}
                          </span>
                          <div className={`flex items-center gap-1 text-xs ${trend.change > 0 ? 'text-expense' :
                            trend.change < 0 ? 'text-income' : 'text-muted-foreground'
                            }`}>
                            {trend.change > 0 ? (
                              <ArrowUpRight className="h-3 w-3" />
                            ) : trend.change < 0 ? (
                              <ArrowDownRight className="h-3 w-3" />
                            ) : (
                              <Minus className="h-3 w-3" />
                            )}
                            {Math.abs(trend.changePercent).toFixed(1)}%
                          </div>
                        </div>
                      </div>
                      <div className="w-full bg-secondary rounded-full h-2">
                        <div
                          className="h-full bg-primary rounded-full transition-all duration-500"
                          style={{ width: `${Math.min(100, Math.abs(trend.changePercent) * 2)}%` }}
                        ></div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          <Card className="border-0 shadow-sm">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Target className="h-5 w-5 text-primary-text" />
                Goal Achievement
              </CardTitle>
              <CardDescription>
                Progress tracking for your financial goals
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                {goals.filter((g: Goal) => new Date(g.deadline || '').getFullYear().toString() === selectedYear).map((goal: Goal) => {
                  const progress = safeRatioPct(goal.current_amount, goal.target_amount);
                  const isCompleted = getGoalEffectiveStatus(goal) === 'Completed';

                  return (
                    <div key={goal.id} className="space-y-2">
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="font-medium text-sm">{goal.title}</p>
                          <p className="text-xs text-muted-foreground">
                            Target: {formatCurrency(convertMoney(goal.target_amount, goal.target_currency, 'USD', rate), 'USD')} •
                            Due: {new Date(goal.deadline).toLocaleDateString()}
                          </p>
                        </div>
                        <div className="text-right">
                          <Badge variant={isCompleted ? "default" : "secondary"} className="text-xs">
                            {isCompleted ? "Completed" : "In Progress"}
                          </Badge>
                          <p className="text-sm font-medium mt-1">{progress.toFixed(1)}%</p>
                        </div>
                      </div>
                      <Progress value={Math.min(100, progress)} className="h-2" />
                    </div>
                  );
                })}
                {goals.filter((g: Goal) => new Date(g.deadline || '').getFullYear().toString() === selectedYear).length === 0 && (
                  <div className="text-center py-8 text-muted-foreground">
                    No goals set for {selectedYear}
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        </div>

        <Card className="border-0 shadow-sm">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Download className="h-5 w-5 text-primary-text" />
              Export Options
            </CardTitle>
            <CardDescription>
              Download your financial data in various formats
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,14rem),1fr))] gap-4">
              <Button variant="outline" className="h-auto md:h-auto min-h-24 flex-col whitespace-normal text-center leading-snug py-4" onClick={exportMonthlyCSV}>
                <Download className="size-6" />
                <span>Monthly Report (CSV)</span>
              </Button>
              <Button variant="outline" className="h-auto md:h-auto min-h-24 flex-col whitespace-normal text-center leading-snug py-4" onClick={exportAnnualPDF}>
                <FileText className="size-6" />
                <span>Annual Summary (PDF)</span>
              </Button>
              <Button variant="outline" className="h-auto md:h-auto min-h-24 flex-col whitespace-normal text-center leading-snug py-4" onClick={exportCategoryCSV}>
                <PieChart className="size-6" />
                <span>Category Analysis (CSV)</span>
              </Button>
            </div>
          </CardContent>
        </Card>
      </PageContainer>
    </div>
  );
}
