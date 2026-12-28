import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { formatDateOnly } from '@/lib/utils/date';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { Target } from 'lucide-react';
import { formatCurrency } from '@/lib/utils/financial';
import { convertMoney, safeRatioPct } from '@/lib/utils/money';
import { getGoalEffectiveStatus } from '@/lib/utils/goals';
import { useToday } from '@/hooks/useToday';
import { Database } from '@/types/database';

type Goal = Database['public']['Tables']['goals']['Row'];

const STATUS_BADGE: Record<Goal['status'], { label: string; variant: 'default' | 'secondary' | 'destructive' }> = {
  Active: { label: 'In Progress', variant: 'secondary' },
  Completed: { label: 'Completed', variant: 'default' },
  Overdue: { label: 'Overdue', variant: 'destructive' },
  Failed: { label: 'Failed', variant: 'destructive' },
};

/** Goals whose deadline falls in the selected year. */
export function GoalAchievement({ yearGoals, year, rate }: { yearGoals: Goal[]; year: string; rate: number }) {
  const today = useToday();
  return (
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
          {yearGoals.map((goal: Goal) => {
            const progress = safeRatioPct(goal.current_amount, goal.target_amount);
            const status = getGoalEffectiveStatus(goal, today);

            return (
              <div key={goal.id} className="space-y-2">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="font-medium text-sm">{goal.title}</p>
                    <p className="text-xs text-muted-foreground">
                      Target: {formatCurrency(convertMoney(goal.target_amount, goal.target_currency, 'USD', rate), 'USD')} •
                      Due: {formatDateOnly(goal.deadline)}
                    </p>
                  </div>
                  <div className="text-right">
                    <Badge variant={STATUS_BADGE[status].variant} className="text-xs">
                      {STATUS_BADGE[status].label}
                    </Badge>
                    <p className="text-sm font-medium mt-1">{progress.toFixed(1)}%</p>
                  </div>
                </div>
                <Progress value={Math.min(100, progress)} className="h-2" />
              </div>
            );
          })}
          {yearGoals.length === 0 && (
            <div className="text-center py-8 text-muted-foreground">
              No goals set for {year}
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
