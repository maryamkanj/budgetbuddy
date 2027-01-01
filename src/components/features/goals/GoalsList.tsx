'use client';

import { Database } from '@/types/database';

import { useMemo, useState, useEffect, useRef } from 'react';
import { useGoals } from '@/providers/GoalProvider';
import { formatCurrency } from '@/lib/utils/financial';
import { getGoalEffectiveStatus, getDaysRemaining, getDeadlineStatus, getGoalUrgency } from '@/lib/utils/goals';
import { useToday } from '@/hooks/useToday';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { StatCard } from '@/components/common/StatCard';
import { PiggyBank, TrendingUp, CheckCircle2, AlertCircle, Calendar, Edit, Trash2, Plus, Wallet } from 'lucide-react';
import type { WalletWithBalance } from '@/lib/utils/wallets';
import { useGoalsPage } from './GoalsClient';

export function GoalsList({ initialGoals = [], wallets = [] }: { initialGoals?: Database['public']['Tables']['goals']['Row'][]; wallets?: WalletWithBalance[] }) {
  const walletNames = useMemo(() => new Map(wallets.map(w => [w.id, w.name])), [wallets]);
  const { goals: ctxGoals, initializeGoals } = useGoals();
  const { openEditModal, openDeleteModal, openAddModal } = useGoalsPage();
  const today = useToday();

  const initializedRef = useRef(false);

  useEffect(() => {
    if (!initializedRef.current) {
      initializeGoals(initialGoals);
      initializedRef.current = true;
    }
  }, [initialGoals, initializeGoals]);

  const goals = initializedRef.current ? ctxGoals : initialGoals;
  const [filter, setFilter] = useState<'all' | 'active' | 'completed' | 'failed' | 'overdue'>('all');

  const filteredGoals = useMemo(() => {
    return goals.filter(goal => {
      if (filter === 'all') return true;
      return getGoalEffectiveStatus(goal, today).toLowerCase() === filter;
    });
  }, [goals, filter, today]);

  const stats = useMemo(() => {
    return {
      total: goals.length,
      active: goals.filter(g => getGoalEffectiveStatus(g, today) === 'Active').length,
      completed: goals.filter(g => getGoalEffectiveStatus(g, today) === 'Completed').length,
      overdue: goals.filter(g => getGoalEffectiveStatus(g, today) === 'Overdue').length,
      failed: goals.filter(g => getGoalEffectiveStatus(g, today) === 'Failed').length,
    };
  }, [goals, today]);

  return (
    <div className="space-y-8">
      <div className="grid grid-cols-1 @lg:grid-cols-2 @4xl:grid-cols-4 gap-4 sm:gap-6">
        <StatCard
          title="Total Goals"
          value={stats.total}
          icon={PiggyBank}
          iconColor="text-primary-text"
          iconBgColor="bg-primary/10"
        />
        <StatCard
          title="Active"
          value={stats.active}
          icon={TrendingUp}
          iconColor="text-primary-text"
          iconBgColor="bg-primary/10"
        />
        <StatCard
          title="Completed"
          value={stats.completed}
          icon={CheckCircle2}
          iconColor="text-income"
          iconBgColor="bg-income/10"
        />
        <StatCard
          title="Overdue"
          value={stats.overdue}
          icon={AlertCircle}
          iconColor="text-expense"
          iconBgColor="bg-expense/10"
        />
      </div>

      <Card className="rounded-xl border border-border bg-card/40 backdrop-blur-md p-2">
        <div className="flex flex-wrap gap-2">
          {(['all', 'active', 'completed', 'failed', 'overdue'] as const).map((opt) => (
            <Button
              key={opt}
              variant={filter === opt ? 'default' : 'ghost'}
              aria-pressed={filter === opt}
              onClick={() => setFilter(opt)}
              className={`flex-1 min-w-[100px] h-11 rounded-xl capitalize font-semibold transition-all ${filter === opt ? 'bg-primary text-white shadow-lg shadow-primary/20' : 'text-muted-foreground hover:bg-foreground/5'
                }`}
            >
              {opt}
            </Button>
          ))}
        </div>
      </Card>

      <div className="space-y-6">
        {filteredGoals.length === 0 ? (
          <Card className="border-dashed border-2 py-20 bg-card/20 rounded-2xl flex flex-col items-center justify-center text-center">
            <div className="h-20 w-20 rounded-full bg-secondary/50 flex items-center justify-center mb-6">
              <PiggyBank className="h-10 w-10 text-muted-foreground opacity-50" />
            </div>
            <h2 className="text-xl font-bold mb-2">No goals found</h2>
            <p className="text-muted-foreground max-w-xs mx-auto mb-8">
              {filter === 'all'
                ? "You haven't set any financial goals yet. Let's start planning for your future!"
                : `You don't have any ${filter} goals at the moment.`}
            </p>
            <Button
              onClick={openAddModal}
              variant="outline"
              className="rounded-xl border-border hover:bg-foreground/5"
            >
              <Plus className="h-4 w-4 mr-2" />
              Add Your First Goal
            </Button>
          </Card>
        ) : (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,17rem),1fr))] gap-6">
            {filteredGoals.map((goal) => {
              const progress = goal.target_amount > 0 ? (goal.current_amount / goal.target_amount) * 100 : 0;
              const effectiveStatus = getGoalEffectiveStatus(goal, today);
              const urgency = getGoalUrgency(goal, today);
              const daysRemaining = getDaysRemaining(goal, today);
              const deadlineStatus = getDeadlineStatus(goal, today);

              return (
                <Card key={goal.id} className="group relative border-border bg-card/70 rounded-2xl shadow-sm hover:shadow-xl hover:translate-y-[-2px] transition-all duration-300 backdrop-blur-md overflow-hidden">
                  <div className="absolute top-4 right-4 z-10">
                    <Badge className={`rounded-lg px-2.5 py-1 text-2xs font-bold uppercase tracking-wider ${
                      effectiveStatus === 'Completed' ? 'bg-brand-success/10 text-brand-success border-brand-success/20' :
                      effectiveStatus === 'Overdue' || effectiveStatus === 'Failed' ? 'bg-destructive/10 text-destructive border-destructive/20' :
                      urgency === 'critical' ? 'bg-warning/10 text-warning border border-warning/20' :
                      urgency === 'high' ? 'bg-warning/10 text-warning border border-warning/20' :
                      'bg-primary/10 text-primary-text border-primary/20'
                    }`}>
                      {effectiveStatus}
                    </Badge>
                  </div>

                  <CardHeader className="pb-4 pt-6 px-6">
                    <div className="space-y-1">
                      <CardTitle className="text-xl font-bold leading-tight group-hover:text-primary-text transition-colors line-clamp-2 break-words">
                        {goal.title}
                      </CardTitle>
                      <div className="flex items-center gap-2 text-sm">
                        <Calendar className="h-3.5 w-3.5" />
                        <span className={daysRemaining !== null && daysRemaining < 0 ? 'text-expense font-medium' : 'text-muted-foreground'}>
                          {deadlineStatus}
                        </span>
                      </div>
                      {goal.wallet_id && (
                        <div className="flex items-center gap-2 text-sm text-muted-foreground" data-testid="goal-wallet">
                          <Wallet className="h-3.5 w-3.5" aria-hidden="true" />
                          <span className="truncate">Linked to {walletNames.get(goal.wallet_id) ?? 'a wallet'}</span>
                        </div>
                      )}
                    </div>
                  </CardHeader>

                  <CardContent className="px-6 pb-6 space-y-6">
                    <div className="space-y-4">
                      <div className="flex flex-wrap justify-between items-end gap-x-4 gap-y-2">
                        <div className="space-y-1">
                          <p className="text-xs font-bold uppercase tracking-widest opacity-50">Current</p>
                          <p className="text-2xl font-mono font-bold tracking-tighter">
                            {formatCurrency(goal.current_amount, goal.target_currency as "USD" | "LBP")}
                          </p>
                        </div>
                        <div className="ml-auto text-right space-y-1">
                          <p className="text-xs font-bold uppercase tracking-widest opacity-50">Target</p>
                          <p className="text-lg font-mono font-medium opacity-80">
                            {formatCurrency(goal.target_amount, goal.target_currency as "USD" | "LBP")}
                          </p>
                        </div>
                      </div>

                      <div className="space-y-2">
                        <div className="flex justify-between text-xs font-bold uppercase tracking-widest">
                          <span className="opacity-50">Completion</span>
                          <span className={effectiveStatus === 'Overdue' ? 'text-expense' : 'text-primary-text'}>
                            {Math.round(progress)}%
                          </span>
                        </div>
                        <Progress 
                          value={progress} 
                          className={`h-3 rounded-full ${
                            effectiveStatus === 'Overdue' ? 'bg-expense/20' : 'bg-foreground/5'
                          }`} 
                        />
                      </div>
                    </div>

                    <div className="flex gap-2 pt-2">
                      <Button
                        variant="ghost"
                        onClick={() => openEditModal(goal)}
                        aria-label={`Edit goal ${goal.title}`}
                        className="flex-1 h-11 rounded-xl bg-secondary/30 hover:bg-secondary/50 text-foreground transition-all"
                      >
                        <Edit className="h-4 w-4 mr-2" />
                        Edit
                      </Button>
                      <Button
                        variant="ghost"
                        onClick={() => openDeleteModal(goal.id)}
                        aria-label={`Delete goal ${goal.title}`}
                        className="h-11 w-11 rounded-xl bg-expense/5 hover:bg-expense/10 text-expense transition-all border border-expense/10"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
