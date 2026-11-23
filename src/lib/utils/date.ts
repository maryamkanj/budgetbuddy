/**
 * First day of the current month as a date-only string (YYYY-MM-01), in UTC.
 * Safe to compare against Postgres `date` columns.
 */
export function monthStartUTC(now: Date = new Date()): string {
  const y = now.getUTCFullYear()
  const m = String(now.getUTCMonth() + 1).padStart(2, '0')
  return `${y}-${m}-01`
}
