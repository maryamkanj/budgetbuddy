import { describe, it, expect } from 'vitest';
import { formatChangedAt, formatRate, rateInUse } from './exchangeRate';
import { DEFAULT_EXCHANGE_RATE, convertMoney } from './money';
import { profileUpdateSchema, userExchangeRateSchema } from '@/lib/validation/auth';

describe('rateInUse', () => {
  it("uses the user's own rate first", () => {
    expect(rateInUse(95000, '2027-01-02T10:00:00Z', '89500', '2026-06-01T00:00:00Z'))
      .toEqual({ rate: 95000, source: 'own', changedAt: '2027-01-02T10:00:00Z' });
  });
  it('reads a numeric string from the database', () => {
    expect(rateInUse('95000.50', null, '89500', null).rate).toBe(95000.5);
  });
  it('falls back to the global rate when the own one is not set', () => {
    expect(rateInUse(null, null, '89500', '2026-06-01T00:00:00Z'))
      .toEqual({ rate: 89500, source: 'global', changedAt: '2026-06-01T00:00:00Z' });
    expect(rateInUse(undefined, undefined, '89500', undefined).source).toBe('global');
  });
  it('falls back to the built-in rate when neither is usable', () => {
    expect(rateInUse(null, null, 'garbage', null)).toEqual({ rate: DEFAULT_EXCHANGE_RATE, source: 'fallback', changedAt: null });
    expect(rateInUse(0, null, undefined, null).source).toBe('fallback');
  });
  it('changes what a conversion gives', () => {
    const own = rateInUse(100000, null, '89500', null).rate;
    expect(convertMoney(1_000_000, 'LBP', 'USD', own)).toBe(10);
    expect(convertMoney(1_000_000, 'LBP', 'USD', rateInUse(null, null, '80000', null).rate)).toBe(12.5);
  });
});

describe('userExchangeRateSchema', () => {
  it('accepts 1,000 to 1,000,000 with up to 2 decimals', () => {
    for (const v of [1000, 89699.58, 1_000_000]) expect(userExchangeRateSchema.safeParse(v).success).toBe(true);
  });
  it('refuses values outside the range, extra decimals and non-numbers', () => {
    for (const v of [999.99, 1_000_000.01, 90000.123, NaN, Infinity]) expect(userExchangeRateSchema.safeParse(v).success).toBe(false);
  });
  it('lets the profile clear the rate with null', () => {
    expect(profileUpdateSchema.safeParse({ exchange_rate: null }).success).toBe(true);
    expect(profileUpdateSchema.safeParse({ exchange_rate: '95000' }).success).toBe(false);
    expect(profileUpdateSchema.safeParse({ exchange_rate_updated_at: '2027-01-01' }).success).toBe(false); // set by the DB only
  });
});

describe('formatting', () => {
  it('formats the rate', () => {
    expect(formatRate(89699.58)).toBe('89,699.58');
    expect(formatRate(95000)).toBe('95,000');
  });
  it('formats the change date in the user timezone', () => {
    expect(formatChangedAt('2027-01-01T23:30:00Z', 'Asia/Beirut')).toBe('2 Jan 2027');
    expect(formatChangedAt('2027-01-01T23:30:00Z', 'UTC')).toBe('1 Jan 2027');
    expect(formatChangedAt(null)).toBeNull();
    expect(formatChangedAt('not a date')).toBeNull();
  });
});
