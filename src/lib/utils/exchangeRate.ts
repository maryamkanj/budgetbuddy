/**
 * Which LBP-per-USD rate the app converts with: the user's own rate when set
 * (users.exchange_rate, 009), else the global one (system_config), else the
 * built-in fallback. Transfers never use it: they keep their stored rate.
 */
import { DEFAULT_EXCHANGE_RATE, toNumber } from '@/lib/utils/money'

/** Allowed range for a user's own rate (same CHECK in 009_user_exchange_rate.sql). */
export const MIN_USER_RATE = 1000
export const MAX_USER_RATE = 1_000_000

export type RateSource = 'own' | 'global' | 'fallback'

export interface RateInfo {
  /** LBP per 1 USD */
  rate: number
  source: RateSource
  /** When that rate was last changed (ISO timestamp), if known */
  changedAt: string | null
}

const usable = (raw: unknown): number | null => {
  if (raw === null || raw === undefined || raw === '') return null
  const n = toNumber(raw)
  return n > 0 ? n : null
}

export function rateInUse(
  own: unknown,
  ownChangedAt: string | null | undefined,
  global: unknown,
  globalUpdatedAt: string | null | undefined
): RateInfo {
  const ownRate = usable(own)
  if (ownRate !== null) return { rate: ownRate, source: 'own', changedAt: ownChangedAt ?? null }
  const globalRate = usable(global)
  if (globalRate !== null) return { rate: globalRate, source: 'global', changedAt: globalUpdatedAt ?? null }
  return { rate: DEFAULT_EXCHANGE_RATE, source: 'fallback', changedAt: null }
}

/** 89699.58 -> '89,699.58' */
export function formatRate(rate: number): string {
  return rate.toLocaleString('en-US', { maximumFractionDigits: 2 })
}

/** When a rate changed, as a date in the user's timezone ('2 Jan 2027'); null if unknown or invalid. */
export function formatChangedAt(iso: string | null, timeZone?: string | null): string | null {
  if (!iso) return null
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return null
  try {
    return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: timeZone || 'UTC' }).format(d)
  } catch {
    return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(d)
  }
}
