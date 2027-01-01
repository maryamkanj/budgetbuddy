'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import type { ActionResult } from '@/lib/actions/actionUtils';
import type { RecurringRunResult } from '@/lib/db/recurringRun';
import { localToday } from '@/lib/utils/goals';
import { useSupabaseAuth } from '@/providers/SupabaseAuthProvider';

/**
 * Adds the repeating transactions that became due, once per day per tab
 * (the server skips anything already created, so a second tab is harmless).
 */
export function RecurringRunner() {
  const router = useRouter();
  // The signed-in user from the client (the root layout is not re-rendered after signing in)
  const userId = useSupabaseAuth().user?.id ?? null;

  useEffect(() => {
    if (!userId) return;
    const key = `bb-recurring-ran:${userId}`;
    const today = localToday();
    try {
      if (sessionStorage.getItem(key) === today) return;
      sessionStorage.setItem(key, today);
    } catch {
      // storage blocked: run anyway
    }
    // A plain request, not a Server Action: a pending action would hold up navigation.
    // No cleanup: in development React runs effects twice, and the second run
    // returns early (already marked), so this first call must finish and report.
    fetch('/api/recurring/run', { method: 'POST' })
      .then((res) => res.json() as Promise<ActionResult<RecurringRunResult>>)
      .catch((): ActionResult<RecurringRunResult> => ({ success: false, error: 'offline' }))
      .then((result) => {
      if (!result.success) {
        try { sessionStorage.removeItem(key); } catch { /* ignore */ }
        return;
      }
      const { created, limitReached } = result.data;
      if (created > 0) {
        toast.success(`${created} repeating transaction${created === 1 ? '' : 's'} added`);
        router.refresh();
      }
      if (limitReached) toast.warning('Monthly transaction limit reached: the other repeating transactions will be added later.');
    });
  }, [userId, router]);

  return null;
}
