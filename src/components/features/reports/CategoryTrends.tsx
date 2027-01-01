import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ArrowDownRight, ArrowUpRight, Minus, PieChart } from 'lucide-react';
import { formatCurrency } from '@/lib/utils/financial';
import type { CategoryTrend } from '@/lib/utils/reportData';

export function CategoryTrends({ trends }: { trends: CategoryTrend[] }) {
  return (
    <Card className="border-0 shadow-sm">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <PieChart className="h-5 w-5 text-primary-text" />
          Category Trends
        </CardTitle>
        <CardDescription>
          Spending per category: this month against last month
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="space-y-4">
          {trends.slice(0, 8).map((trend) => (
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
                      {trend.previous === 0 && trend.current > 0 ? (
                        'New'
                      ) : trend.change > 0 ? (
                        <ArrowUpRight className="h-3 w-3" />
                      ) : trend.change < 0 ? (
                        <ArrowDownRight className="h-3 w-3" />
                      ) : (
                        <Minus className="h-3 w-3" />
                      )}
                      {trend.previous > 0 && `${Math.abs(trend.changePercent).toFixed(1)}%`}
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
  );
}
