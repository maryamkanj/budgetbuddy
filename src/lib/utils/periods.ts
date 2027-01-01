/**
 * Periods for the total cards: this month, last month, this year, all time.
 * Pure date maths on 'YYYY-MM-DD' strings (UTC), see src/lib/utils/date.ts.
 */
import { addDays, monthLabel, monthRange } from '@/lib/utils/date'

export const PERIODS = ['month', 'last-month', 'year', 'all'] as const
export type Period = (typeof PERIODS)[number]

export const PERIOD_NAME: Record<Period, string> = {
  month: 'This month',
  'last-month': 'Last month',
  year: 'This year',
  all: 'All time',
}

/** Anything from the URL; unknown values fall back to this month. */
export function parsePeriod(raw: unknown): Period {
  return typeof raw === 'string' && (PERIODS as readonly string[]).includes(raw) ? (raw as Period) : 'month'
}

export interface PeriodRange {
  from: string
  to: string
  /** Shown on the cards, e.g. 'JANUARY 2027', '2027', 'ALL TIME' */
  label: string
}

/**
 * Inclusive date range for a period, given today in the user's timezone.
 * For 'all', pass the earliest and latest transaction dates (null when there are none).
 */
export function periodRange(
  period: Period,
  today: string,
  span: { earliest: string | null; latest: string | null } = { earliest: null, latest: null }
): PeriodRange | null {
  if (period === 'month') {
    const m = monthRange(today)
    return { ...m, label: monthLabel(m.from) }
  }
  if (period === 'last-month') {
    const m = monthRange(addDays(monthRange(today).from, -1))
    return { ...m, label: monthLabel(m.from) }
  }
  if (period === 'year') {
    const y = today.slice(0, 4)
    return { from: `${y}-01-01`, to: `${y}-12-31`, label: y }
  }
  if (!span.earliest) return null // no transactions at all
  const latest = span.latest && span.latest > today ? span.latest : today
  return { from: span.earliest, to: latest, label: 'ALL TIME' }
}

/**
 * Splits an inclusive range into consecutive pieces of at most `maxDays` days
 * (the aggregates RPC accepts at most 400 days per call).
 */
export function splitRange(from: string, to: string, maxDays = 366): { from: string; to: string }[] {
  const out: { from: string; to: string }[] = []
  let start = from
  while (start <= to) {
    const end = addDays(start, maxDays - 1)
    out.push({ from: start, to: end < to ? end : to })
    start = addDays(end, 1)
  }
  return out
}
