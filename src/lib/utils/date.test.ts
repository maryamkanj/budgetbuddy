import { describe, expect, it } from 'vitest';
import { addDays, formatDateOnly, isoWeekStart, isValidTimeZone, lastWeekStarts, monthLabel, monthRange, shortDateLabel, todayInTimeZone } from './date';

describe('todayInTimeZone', () => {
  // 2026-11-30 22:30 UTC: already Dec 1 in Beirut (UTC+2), still Nov 30 in UTC and New York.
  const now = new Date('2026-11-30T22:30:00Z');

  it('uses the profile timezone for the calendar date', () => {
    expect(todayInTimeZone('Asia/Beirut', now)).toBe('2026-12-01');
    expect(todayInTimeZone('America/New_York', now)).toBe('2026-11-30');
    expect(todayInTimeZone('UTC', now)).toBe('2026-11-30');
  });

  it('falls back to UTC for missing or invalid timezones', () => {
    expect(todayInTimeZone(null, now)).toBe('2026-11-30');
    expect(todayInTimeZone('Not/AZone', now)).toBe('2026-11-30');
    expect(isValidTimeZone('Not/AZone')).toBe(false);
    expect(isValidTimeZone('Europe/Paris')).toBe(true);
  });
});

describe('monthRange', () => {
  it('handles month lengths and leap years', () => {
    expect(monthRange('2026-11-29')).toEqual({ from: '2026-11-01', to: '2026-11-30' });
    expect(monthRange('2028-02-10')).toEqual({ from: '2028-02-01', to: '2028-02-29' });
    expect(monthRange('2026-12-31')).toEqual({ from: '2026-12-01', to: '2026-12-31' });
  });
});

describe('week helpers', () => {
  it('finds the Monday of the ISO week (like Postgres date_trunc week)', () => {
    expect(isoWeekStart('2026-11-29')).toBe('2026-11-23'); // Sunday
    expect(isoWeekStart('2026-11-23')).toBe('2026-11-23'); // Monday
    expect(isoWeekStart('2026-01-01')).toBe('2025-12-29'); // crosses the year
  });

  it('lists the last n week starts, oldest first', () => {
    expect(lastWeekStarts('2026-11-29', 4)).toEqual(['2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23']);
  });

  it('adds days across month ends and labels dates without timezone shifts', () => {
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01');
    expect(addDays('2026-01-01', -1)).toBe('2025-12-31');
    expect(shortDateLabel('2026-11-23')).toBe('Nov 23');
  });
});

describe('formatDateOnly', () => {
  // Run with TZ=America/Los_Angeles too: new Date('2026-03-01').toLocaleDateString() shows Feb 28 there.
  it('shows the stored calendar day in any browser timezone', () => {
    expect(formatDateOnly('2026-03-01')).toBe('Mar 1, 2026');
    expect(formatDateOnly('2026-01-01', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })).toBe('Thu, Jan 1, 2026');
  });

  it('uses the date part of a timestamp and ignores bad input', () => {
    expect(formatDateOnly('2026-12-31T23:30:00+00:00')).toBe('Dec 31, 2026');
    expect(formatDateOnly('not a date')).toBe('');
  });
});

describe('monthLabel', () => {
  it('names the month a date falls in, without shifting by timezone', () => {
    expect(monthLabel('2027-01-01')).toBe('JANUARY 2027');
    expect(monthLabel('2026-12-31')).toBe('DECEMBER 2026');
  });
});

describe('month boundary in Beirut vs UTC (the bug the profile timezone sync fixes)', () => {
  it('is already January in Beirut while UTC is still on December 31', () => {
    const now = new Date('2026-12-31T23:30:00Z'); // 01:30 on Jan 1 in Beirut
    expect(monthRange(todayInTimeZone('Asia/Beirut', now)).from).toBe('2027-01-01');
    expect(monthRange(todayInTimeZone('UTC', now)).from).toBe('2026-12-01');
  });
});
