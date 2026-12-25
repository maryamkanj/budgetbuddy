'use client';

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Database } from '@/types/database';
import { PiggyBank, Calendar, DollarSign, Edit, Trash2 } from 'lucide-react';
import { useGoals } from '@/providers/GoalProvider';
import Link from 'next/link';
import { toast } from 'sonner';
import { useState } from 'react';
import { DeleteConfirmModal } from '@/components/common/DeleteConfirmModal';
import { formatCurrency } from '@/lib/utils/financial';
import { getGoalEffectiveStatus, getDaysRemaining, getDeadlineStatus, getGoalUrgency } from '@/lib/utils/goals';

type Goal = Database['public']['Tables']['goals']['Row'];

interface GoalsProgressProps {
  goals: Goal[];
  limit?: number;
}

export function GoalsProgress({ goals, limit = 3 }: GoalsProgressProps) {
  const { deleteGoal } = useGoals();
  const [goalToDelete, setGoalToDelete] = useState<string | null>(null);



  const formatDate = (dateString: string) => {
    if (!dateString) return 'No date';
    return new Date(dateString).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    });
  };

  const activeGoals = goals.filter(goal => getGoalEffectiveStatus(goal) === 'Active');

  if (activeGoals.length === 0) {
    return (
      <Card className="rounded-2xl border-dashed">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <PiggyBank className="h-5 w-5 text-primary-text" />
            Savings Goals
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="text-center py-6">
            <p className="text-muted-foreground mb-4">
              Setting your first goal is the first step to successful saving.
            </p>
            <Link href="/goals" className="text-sm text-primary-text hover:underline font-medium">
              Set First Goal
            </Link>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="border-border shadow-sm rounded-2xl">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <PiggyBank className="h-5 w-5 text-primary-text" />
          Savings Goals
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {activeGoals.slice(0, limit).map((goal) => {
          const progress = goal.target_amount > 0 ? (goal.current_amount / goal.target_amount) * 100 : 0;
          const urgency = getGoalUrgency(goal);
          const daysRemaining = getDaysRemaining(goal);
          const deadlineStatus = getDeadlineStatus(goal);

          return (
            <div key={goal.id} className="space-y-3 p-3 sm:p-4 border border-foreground/5 rounded-2xl bg-card/40 hover:bg-card/60 transition-all duration-300 group relative overflow-hidden">
              <div className="absolute top-0 right-0 p-2 opacity-5 pointer-events-none">
                <PiggyBank className="h-12 w-12 text-primary-text" />
              </div>
              <div className="flex flex-wrap justify-between items-start gap-x-2 relative z-10 [overflow-wrap:anywhere]">
                <h4 className="min-w-0 flex-1 basis-40 font-semibold text-sm break-words">{goal.title}</h4>
                <div className="flex items-center gap-2 shrink-0 ml-auto">
                  {daysRemaining !== null && (
                    <span className={`text-2xs px-2 py-0.5 rounded-full font-medium ${
                      urgency === 'critical' ? 'bg-destructive/10 text-destructive border border-destructive/20' :
                      urgency === 'high' ? 'bg-destructive/10 text-destructive border border-destructive/20' :
                      urgency === 'medium' ? 'bg-warning/10 text-warning border border-warning/20' :
                      'bg-muted/10 text-muted-foreground'
                    }`}>
                      {deadlineStatus}
                    </span>
                  )}
                  {!goal.id.startsWith('temp-') && (
                    <div className="flex gap-1 md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100 transition-opacity">
                      <Link
                        href={`/goals?edit=${goal.id}`}
                        aria-label={`Edit goal ${goal.title}`}
                        className="flex size-11 md:size-7 items-center justify-center rounded-md text-muted-foreground hover:text-primary-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <Edit className="h-3 w-3" />
                      </Link>
                      <button
                        type="button"
                        aria-label={`Delete goal ${goal.title}`}
                        onClick={() => setGoalToDelete(goal.id)}
                        className="flex size-11 md:size-7 items-center justify-center rounded-md text-muted-foreground hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  )}
                </div>
              </div>

              <Progress 
                value={progress} 
                className={`h-1.5 ${
                  urgency === 'critical' || urgency === 'high' ? 'bg-destructive/20' : 'bg-brand-success/20'
                }`} 
              />

              <div className="flex flex-wrap justify-between gap-2 text-2xs text-muted-foreground pt-1">
                <div className="flex items-center gap-1.5 min-w-0">
                  <DollarSign className="h-3 w-3 text-primary-text shrink-0" />
                  <span className="font-mono min-w-0 [overflow-wrap:anywhere]">{formatCurrency(goal.current_amount, goal.target_currency)} / {formatCurrency(goal.target_amount, goal.target_currency)}</span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <Calendar className="h-3 w-3" />
                  <span className={daysRemaining !== null && daysRemaining < 0 ? 'text-destructive' : ''}>
                    {formatDate(goal.deadline)}
                  </span>
                </div>
              </div>

              <div className={`text-right text-2xs font-bold uppercase tracking-tighter ${
                urgency === 'critical' || urgency === 'high' ? 'text-destructive' : 'text-brand-success'
              }`}>
                {progress.toFixed(1)}% ACHIEVED
              </div>
            </div>
          );
        })}

        {activeGoals.length > limit && (
          <div className="text-center pt-2">
            <Link href="/goals" className="text-xs text-muted-foreground hover:text-primary-text transition-colors">
              +{activeGoals.length - limit} more goals • View All
            </Link>
          </div>
        )}
      </CardContent>
      <DeleteConfirmModal
        isOpen={!!goalToDelete}
        onClose={() => setGoalToDelete(null)}
        onConfirm={async () => {
          if (!goalToDelete) return;
          try {
            await deleteGoal(goalToDelete);
            toast.success('Goal deleted');
            setGoalToDelete(null);
          } catch (err) {
            console.error(err);
            toast.error('Failed to delete goal');
          }
        }}
        title="Delete Goal"
        description="Are you sure you want to delete this goal? This will remove all progress data."
      />
    </Card>
  );
}
