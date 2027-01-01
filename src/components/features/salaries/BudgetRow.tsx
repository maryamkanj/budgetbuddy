'use client';

import { Progress } from '@/components/ui/progress';
import { formatCurrency } from '@/lib/utils/financial';
import { cn } from '@/lib/utils';
import type { Budget, BudgetStatus } from '@/lib/utils/budgets';

const BAR_COLOR: Record<BudgetStatus, string> = {
  ok: 'bg-primary',
  warning: 'bg-warning',
  over: 'bg-destructive',
};

const STATUS_TEXT: Record<BudgetStatus, string> = {
  ok: '',
  warning: 'Almost used up',
  over: 'Over budget',
};

/** "Food: $450 of $600 spent" with a bar: amber from 80%, red over 100%. */
export function BudgetRow({ budget, subtitle }: { budget: Budget; subtitle?: string }) {
  const { category, spent, planned, currency, pct, status } = budget;
  return (
    <div className="space-y-1.5" data-testid="budget" data-status={status}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="min-w-0 break-words text-sm font-medium text-foreground">
          {category}
          {subtitle && <span className="ml-1 text-xs font-normal text-muted-foreground">{subtitle}</span>}
        </span>
        <span className={cn('text-xs font-semibold', status === 'over' ? 'text-destructive' : status === 'warning' ? 'text-warning' : 'text-muted-foreground')}>
          {STATUS_TEXT[status] ? `${STATUS_TEXT[status]} · ${pct}%` : `${pct}%`}
        </span>
      </div>
      <Progress
        value={Math.min(100, pct)}
        className="h-2 bg-foreground/10"
        indicatorClassName={BAR_COLOR[status]}
        aria-label={`${category}: ${pct}% of budget spent`}
      />
      <p className="font-mono text-xs text-muted-foreground" data-testid="budget-text">
        {category}: {formatCurrency(spent, currency)} of {formatCurrency(planned, currency)} spent
      </p>
    </div>
  );
}
