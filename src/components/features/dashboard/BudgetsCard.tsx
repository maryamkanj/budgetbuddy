'use client';

import Link from 'next/link';
import { Target } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { BudgetRow } from '@/components/features/salaries/BudgetRow';
import { sortByFullest, type Budget } from '@/lib/utils/budgets';

const SHOWN = 5;

/** This pay period's budgets, fullest first. Hidden until a salary has one. */
export function BudgetsCard({ budgets }: { budgets: Budget[] }) {
  if (budgets.length === 0) return null;
  const sorted = sortByFullest(budgets);
  const manySalaries = new Set(budgets.map(b => b.salaryId)).size > 1;

  return (
    <Card className="border-border shadow-sm" data-testid="dashboard-budgets">
      <CardHeader className="flex flex-row items-center justify-between pb-2">
        <CardTitle className="flex items-center gap-2">
          <Target className="h-5 w-5 text-primary-text" aria-hidden="true" />
          Budgets
        </CardTitle>
        <Link href="/salaries" className="inline-flex items-center min-h-11 md:min-h-0 text-sm text-primary-text hover:underline font-medium">
          Manage
        </Link>
      </CardHeader>
      <CardContent className="space-y-4">
        {sorted.slice(0, SHOWN).map(b => (
          <BudgetRow key={b.allocationId} budget={b} subtitle={manySalaries ? `(${b.salaryName})` : undefined} />
        ))}
        {sorted.length > SHOWN && (
          <p className="text-xs text-muted-foreground">+{sorted.length - SHOWN} more on the salaries page</p>
        )}
      </CardContent>
    </Card>
  );
}
