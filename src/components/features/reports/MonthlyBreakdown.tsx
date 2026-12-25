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
          Month-by-month saving, spending and the difference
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
                      <span className="text-muted-foreground">Saved: </span>
                      <span className="font-medium text-income">{formatCurrency(report.saved, 'USD')}</span>
                    </div>
                    <div>
                      <span className="text-muted-foreground">Spent: </span>
                      <span className="font-medium text-expense">{formatCurrency(report.spent, 'USD')}</span>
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
                  <div className="w-full bg-secondary rounded-full h-2">
                    <Progress
                      value={Math.max(0, Math.min(100, report.netRatio))}
                      className="h-2"
                    />
                  </div>
                  <span className="text-xs text-muted-foreground mt-1">
                    {report.netRatio.toFixed(1)}% of savings kept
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
