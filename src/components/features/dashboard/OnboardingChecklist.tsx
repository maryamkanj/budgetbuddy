'use client';

import { useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, Circle, X } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

interface OnboardingChecklistProps {
  hasSalary: boolean;
  hasTransaction: boolean;
  hasGoal: boolean;
  /** Any wallet has a starting balance, or income was recorded */
  hasStartingBalances: boolean;
}

export function OnboardingChecklist({ hasSalary, hasTransaction, hasGoal, hasStartingBalances }: OnboardingChecklistProps) {
  // Dismissal is intentionally not persisted: the checklist is derived from data
  // and disappears for good once every step is done.
  const [dismissed, setDismissed] = useState(false);

  const steps = [
    { done: hasSalary, label: 'Add your salary', hint: 'Sets your monthly budget', href: '/salaries' },
    { done: hasStartingBalances, label: 'Set your starting balances', hint: 'What is in each wallet today', href: '/wallets' },
    { done: hasTransaction, label: 'Add a transaction', hint: 'Log your first spending or saving', href: '/transactions' },
    { done: hasGoal, label: 'Set a savings goal', hint: 'Give your money a purpose', href: '/goals' },
  ];
  const completed = steps.filter(s => s.done).length;

  if (dismissed || completed === steps.length) return null;

  return (
    <Card className="border-primary/30 bg-primary/5 shadow-sm">
      <CardHeader className="flex flex-row items-start justify-between gap-4 pb-2">
        <div className="space-y-1">
          <CardTitle className="text-lg font-bold">Get started with BudgetBuddy</CardTitle>
          <p className="text-sm text-muted-foreground" aria-live="polite">
            {completed} of {steps.length} steps done
          </p>
        </div>
        <Button
          variant="ghost"
          size="icon-sm"
          className="shrink-0"
          aria-label="Dismiss getting started checklist"
          onClick={() => setDismissed(true)}
        >
          <X className="h-4 w-4" />
        </Button>
      </CardHeader>
      <CardContent>
        <ul className="grid grid-cols-1 gap-3 @2xl:grid-cols-2 @5xl:grid-cols-4">
          {steps.map(step => (
            <li key={step.label}>
              <Link
                href={step.href}
                className="flex items-center gap-3 rounded-xl border border-border bg-card/60 p-3 transition-colors hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {step.done ? (
                  <CheckCircle2 className="h-5 w-5 shrink-0 text-income" aria-hidden="true" />
                ) : (
                  <Circle className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                )}
                <span className="min-w-0">
                  <span className={`block text-sm font-semibold ${step.done ? 'text-muted-foreground line-through' : 'text-foreground'}`}>
                    {step.label}
                    <span className="sr-only">{step.done ? ' (done)' : ' (to do)'}</span>
                  </span>
                  <span className="block truncate text-xs text-muted-foreground">{step.hint}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
