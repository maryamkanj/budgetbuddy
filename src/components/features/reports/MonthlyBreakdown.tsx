import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { BarChart3 } from 'lucide-react';
import { formatCurrency } from '@/lib/utils/financial';
import type { MonthlyReport } from '@/lib/utils/reportData';

export function MonthlyBreakdown({ reports }: { reports: MonthlyReport[] }) {
  return (
    <Card className="border-0 shadow-sm">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <BarChart3 className="h-5 w-5 text-primary-text" />
          Monthly Breakdown
        </CardTitle>
        <CardDescription>
          Month by month: income, spending, saving, what was left (income − spending) and the savings rate
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="space-y-4">
          {reports.map((report) => (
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
                      <span className="text-muted-foreground">Spent: </span>
                      <span className="font-medium text-expense">{formatCurrency(report.spent, 'USD')}</span>
                    </div>
                    <div>
                      <span className="text-muted-foreground">Saved: </span>
                      <span className="font-medium text-income">{formatCurrency(report.saved, 'USD')}</span>
                    </div>
                    <div>
                      <span className="text-muted-foreground">Net: </span>
                      <span className={`font-medium ${report.net >= 0 ? 'text-income' : 'text-expense'}`}>
                        {formatCurrency(report.net, 'USD')}
                      </span>
                    </div>
                  </div>
                </div>
                <div className="sm:ml-12">
                  <Progress
                    value={Math.max(0, Math.min(100, report.savingsRate ?? 0))}
                    className="h-2 bg-secondary"
                    aria-label={`${report.month} savings rate`}
                  />
                  <span className="text-xs text-muted-foreground mt-1">
                    {report.savingsRate === null ? 'No income recorded' : `${report.savingsRate.toFixed(1)}% of income saved`}
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
