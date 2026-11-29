/**
 * Money helpers.
 *
 * Amounts are stored as DECIMAL(12,2) in the DB and travel as JS numbers.
 * To avoid float drift (0.1 + 0.2 !== 0.3) all sums go through sumMoney and
 * all conversions/ratios are rounded once, at the edge, with roundMoney.
 */

export type Currency = 'USD' | 'LBP';

/** Fallback LBP-per-USD rate, used when system_config has no valid value. */
export const DEFAULT_EXCHANGE_RATE = 89699.58;

/** Decimals shown/stored per currency (LBP has no useful minor unit). */
const DECIMALS: Record<Currency, number> = { USD: 2, LBP: 0 };

/** Coerce anything (string, null, NaN) to a finite number, else 0. */
export function toNumber(value: unknown): number {
  const n = typeof value === 'number' ? value : parseFloat(String(value ?? ''));
  return Number.isFinite(n) ? n : 0;
}

/** Round to the currency's precision. Never returns -0 or NaN. */
export function roundMoney(amount: number, currency: Currency = 'USD'): number {
  const n = toNumber(amount);
  const factor = 10 ** DECIMALS[currency];
  const rounded = Math.round((Math.abs(n) + Number.EPSILON) * factor) / factor;
  return n < 0 && rounded !== 0 ? -rounded : rounded;
}

/** Sum in integer cents so repeated 0.1 additions stay exact. */
export function sumMoney(values: ReadonlyArray<number | null | undefined>): number {
  let cents = 0;
  for (const v of values) {
    cents += Math.round(toNumber(v) * 100);
  }
  return cents / 100;
}

/** Returns a usable rate: finite and > 0, otherwise the default. */
export function resolveRate(raw: unknown): number {
  const n = toNumber(raw);
  return n > 0 ? n : DEFAULT_EXCHANGE_RATE;
}

/** Convert between currencies using the LBP-per-USD rate, rounded once. */
export function convertMoney(
  amount: number,
  from: Currency,
  to: Currency,
  rate: number = DEFAULT_EXCHANGE_RATE
): number {
  const n = toNumber(amount);
  if (from === to) return roundMoney(n, to);
  const r = resolveRate(rate);
  return roundMoney(from === 'LBP' ? n / r : n * r, to);
}

/** part / whole as a percentage; 0 when whole is 0 or negative. */
export function safeRatioPct(part: number, whole: number): number {
  const w = toNumber(whole);
  if (w <= 0) return 0;
  return (toNumber(part) / w) * 100;
}

/** Clamp negatives to 0 (for values that must never be below zero). */
export function nonNegative(amount: number): number {
  return Math.max(0, toNumber(amount));
}
