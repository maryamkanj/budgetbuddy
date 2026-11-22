import 'server-only'

/**
 * Minimal in-memory sliding-window rate limiter.
 * Best-effort only: state is per server instance, so on serverless platforms it
 * limits bursts per warm instance but is not a global guarantee.
 */
const buckets = new Map<string, number[]>()
const MAX_KEYS = 10_000

export interface RateLimitOptions {
  limit: number
  windowMs: number
}

export function rateLimit(key: string, { limit, windowMs }: RateLimitOptions): { ok: boolean; retryAfterSec: number } {
  const now = Date.now()
  const hits = (buckets.get(key) ?? []).filter((t) => now - t < windowMs)

  if (hits.length >= limit) {
    buckets.set(key, hits)
    return { ok: false, retryAfterSec: Math.ceil((windowMs - (now - hits[0])) / 1000) }
  }

  hits.push(now)
  buckets.set(key, hits)

  if (buckets.size > MAX_KEYS) {
    for (const [k, v] of buckets) {
      if (v.every((t) => now - t >= windowMs)) buckets.delete(k)
    }
  }
  return { ok: true, retryAfterSec: 0 }
}

export const AUTH_LIMITS = {
  signIn: { limit: 5, windowMs: 15 * 60 * 1000 },
  signUp: { limit: 5, windowMs: 60 * 60 * 1000 },
  changePassword: { limit: 5, windowMs: 15 * 60 * 1000 },
  deleteAccount: { limit: 5, windowMs: 15 * 60 * 1000 },
} as const
