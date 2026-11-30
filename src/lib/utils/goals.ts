import { Database } from '@/types/database';
import { toNumber } from '@/lib/utils/money';

export type GoalStatus = Database['public']['Tables']['goals']['Row']['status'];
type GoalLike = {
  status: GoalStatus | string | null;
  current_amount: number | string | null;
  target_amount: number | string | null;
  deadline: string | null;
};

/*
 * Goal status rules (single source of truth, used by the server and the UI):
 *   Failed    - only when the goal was explicitly marked as failed
 *   Completed - current_amount >= target_amount
 *   Overdue   - not completed and the deadline is before today
 *   Active    - everything else
 * 'Overdue' depends on today's date, so it is never stored: the DB keeps
 * Active/Completed/Failed and Overdue is always computed on read.
 * Dates are compared as 'YYYY-MM-DD' strings, so there is no timezone math.
 */

/** Today's date in the browser's (or server's) local timezone, as YYYY-MM-DD. */
export function localToday(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** Date part of a date or timestamp string, or null. */
function dateOnly(value: string | null | undefined): string | null {
  if (!value) return null;
  const d = value.slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null;
}

/** The status to persist when a goal is created or updated. */
export function storedGoalStatus(
  currentAmount: number | string | null,
  targetAmount: number | string | null,
  markedFailed = false
): 'Active' | 'Completed' | 'Failed' {
  if (markedFailed) return 'Failed';
  const target = toNumber(targetAmount);
  return target > 0 && toNumber(currentAmount) >= target ? 'Completed' : 'Active';
}

/** The status to display, including time-dependent Overdue detection. */
export function getGoalEffectiveStatus(goal: GoalLike, today: string = localToday()): GoalStatus {
  const stored = storedGoalStatus(goal.current_amount, goal.target_amount, goal.status === 'Failed');
  if (stored !== 'Active') return stored;
  const deadline = dateOnly(goal.deadline);
  return deadline && deadline < today ? 'Overdue' : 'Active';
}

export function isGoalOverdue(goal: GoalLike, today: string = localToday()): boolean {
  return getGoalEffectiveStatus(goal, today) === 'Overdue';
}

/** Days until the deadline (0 = due today, negative if past), or null without a deadline. */
export function getDaysRemaining(goal: GoalLike, today: string = localToday()): number | null {
  const deadline = dateOnly(goal.deadline);
  if (!deadline) return null;
  const ms = Date.parse(`${deadline}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`);
  return Math.round(ms / 86_400_000);
}

/** Human-readable deadline status. */
export function getDeadlineStatus(goal: GoalLike, today: string = localToday()): string {
  const daysRemaining = getDaysRemaining(goal, today);
  if (daysRemaining === null) return 'No deadline';
  if (daysRemaining < 0) return `${Math.abs(daysRemaining)} days overdue`;
  if (daysRemaining === 0) return 'Due today';
  if (daysRemaining === 1) return 'Due tomorrow';
  return `${daysRemaining} days left`;
}

/** Urgency level for styling purposes. */
export function getGoalUrgency(goal: GoalLike, today: string = localToday()): 'low' | 'medium' | 'high' | 'critical' {
  const daysRemaining = getDaysRemaining(goal, today);
  if (daysRemaining === null) return 'low';
  if (daysRemaining <= 3) return 'critical';
  if (daysRemaining <= 7) return 'high';
  if (daysRemaining <= 30) return 'medium';
  return 'low';
}
