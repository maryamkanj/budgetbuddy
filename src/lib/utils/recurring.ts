/**
 * Repeating transactions: which days a monthly rule is due. Pure, date-only
 * strings ('YYYY-MM-DD', compared as text). The rule is due on its day of
 * the month, moved to the last day in shorter months (31 -> Feb 28 or 29).
 */
import { addDays, monthRange } from '@/lib/utils/date'
import { payDayInMonth } from '@/lib/utils/salaryPay'

/** At most this many past-due entries are created per rule in one run (a long absence). */
export const MAX_CATCH_UP = 12

export interface RecurringSchedule {
  day_of_month: number
  start_date: string
  end_date: string | null
  /** The last due day already handled (created or skipped), null if none yet */
  last_created_on: string | null
  paused: boolean
}

const nextMonth = (date: string) => addDays(monthRange(date).to, 1)

/** The first day that can still be due: the day after the last handled one, never before the start. */
function firstOpenDay(rule: RecurringSchedule): string {
  const afterLast = rule.last_created_on ? addDays(rule.last_created_on, 1) : rule.start_date
  return afterLast > rule.start_date ? afterLast : rule.start_date
}

/**
 * Due days not handled yet, up to today (and the end date), oldest first.
 * Paused rules have none. Running it again after last_created_on was moved
 * to the last returned day gives nothing new.
 */
export function dueDates(rule: RecurringSchedule, today: string, max: number = MAX_CATCH_UP): string[] {
  if (rule.paused) return []
  const from = firstOpenDay(rule)
  const until = rule.end_date && rule.end_date < today ? rule.end_date : today
  const dates: string[] = []
  for (let month = monthRange(from).from; month <= until && dates.length < max; month = nextMonth(month)) {
    const due = payDayInMonth(month, rule.day_of_month)
    if (due >= from && due <= until) dates.push(due)
  }
  return dates
}

/** The next day the rule will be due after today, or null when it has ended. Ignores paused. */
export function nextDueDate(rule: RecurringSchedule, today: string): string | null {
  const from = [firstOpenDay(rule), addDays(today, 1)].sort()[1]
  for (let month = monthRange(from).from, i = 0; i < 24; month = nextMonth(month), i++) {
    const due = payDayInMonth(month, rule.day_of_month)
    if (rule.end_date && due > rule.end_date) return null
    if (due >= from) return due
  }
  return null
}

/**
 * last_created_on when a paused rule resumes: the months missed while it was
 * paused are not created; a day due today still is.
 */
export function resumedLastCreatedOn(lastCreatedOn: string | null, today: string): string {
  const yesterday = addDays(today, -1)
  return lastCreatedOn && lastCreatedOn > yesterday ? lastCreatedOn : yesterday
}

/**
 * Automatic salary payments: a due day is skipped when a payment of that
 * salary is already recorded in the same month (recorded by hand, or early).
 */
export function unpaidDueDates(dates: readonly string[], paymentDates: readonly string[]): string[] {
  const paidMonths = new Set(paymentDates.map(d => d.slice(0, 7)))
  return dates.filter(d => !paidMonths.has(d.slice(0, 7)))
}
