/**
 * First day of the current month as a date-only string (YYYY-MM-01), in UTC.
 * Safe to compare against Postgres `date` columns.
 */
export function monthStartUTC(now: Date = new Date()): string {
  const y = now.getUTCFullYear()
  const m = String(now.getUTCMonth() + 1).padStart(2, '0')
  return `${y}-${m}-01`
}

/*
 * Date-only helpers. All values are 'YYYY-MM-DD' strings and all math is done
 * in UTC, so the result never depends on the server's or browser's timezone.
 */

const pad = (n: number) => String(n).padStart(2, '0')
const toIso = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
const parseIso = (s: string) => new Date(`${s}T00:00:00Z`)

/** True if `tz` is an IANA timezone the runtime understands. */
export function isValidTimeZone(tz: unknown): tz is string {
  if (typeof tz !== 'string' || tz.length === 0 || tz.length > 64) return false
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz })
    return true
  } catch {
    return false
  }
}

/** Today's calendar date in `timeZone` (falls back to UTC). */
export function todayInTimeZone(timeZone?: string | null, now: Date = new Date()): string {
  const tz = isValidTimeZone(timeZone) ? timeZone : 'UTC'
  // en-CA formats as YYYY-MM-DD
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
}

export function addDays(date: string, days: number): string {
  const d = parseIso(date)
  d.setUTCDate(d.getUTCDate() + days)
  return toIso(d)
}

/** First and last day of the month containing `date`. */
export function monthRange(date: string): { from: string; to: string } {
  const d = parseIso(date)
  const from = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1))
  const to = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0))
  return { from: toIso(from), to: toIso(to) }
}

/** Monday of the ISO week containing `date` (matches Postgres date_trunc('week')). */
export function isoWeekStart(date: string): string {
  const d = parseIso(date)
  const dow = (d.getUTCDay() + 6) % 7 // Monday = 0
  return addDays(date, -dow)
}

/** Starts of the last `n` ISO weeks, oldest first, ending with the week of `today`. */
export function lastWeekStarts(today: string, n: number): string[] {
  const current = isoWeekStart(today)
  return Array.from({ length: n }, (_, i) => addDays(current, -7 * (n - 1 - i)))
}

/** 'Nov 24' style label for a date-only string, timezone-independent. */
export function shortDateLabel(date: string): string {
  return formatDateOnly(date, { month: 'short', day: 'numeric' })
}

/**
 * Formats a 'YYYY-MM-DD' date (or the date part of a timestamp) for display.
 * `new Date('2026-03-01').toLocaleDateString()` shows Feb 28 west of UTC, and an
 * unspecified locale differs between server and browser; this does neither.
 */
/** 'JANUARY 2027' for a date-only string: names the month that "this month" totals cover. */
export function monthLabel(date: string): string {
  return formatDateOnly(date, { month: 'long', year: 'numeric' }).toUpperCase()
}

export function formatDateOnly(
  date: string,
  options: Intl.DateTimeFormatOptions = { year: 'numeric', month: 'short', day: 'numeric' }
): string {
  const d = parseIso(date.slice(0, 10))
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleDateString('en-US', { ...options, timeZone: 'UTC' })
}
