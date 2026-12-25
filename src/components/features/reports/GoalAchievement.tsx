import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { Target } from 'lucide-react';
import { formatCurrency } from '@/lib/utils/financial';
import { convertMoney, safeRatioPct } from '@/lib/utils/money';
import { getGoalEffectiveStatus } from '@/lib/utils/goals';
import { Database } from '@/types/database';

type Goal = Database['public']['Tables']['goals']['Row'];

/** Goals whose deadline falls in the selected year. */
export function GoalAchievement({ yearGoals, year, rate }: { yearGoals: Goal[]; year: string; rate: number }) {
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
