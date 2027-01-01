import { describe, it, expect } from 'vitest';
import { dueDates, nextDueDate, resumedLastCreatedOn, unpaidDueDates, MAX_CATCH_UP, type RecurringSchedule } from './recurring';

const rule = (over: Partial<RecurringSchedule> = {}): RecurringSchedule => ({
  day_of_month: 15, start_date: '2027-01-15', end_date: null, last_created_on: null, paused: false, ...over,
});

describe('dueDates', () => {
  it('is due on its day every month, up to today', () => {
    expect(dueDates(rule(), '2027-03-20')).toEqual(['2027-01-15', '2027-02-15', '2027-03-15']);
    expect(dueDates(rule(), '2027-03-14')).toEqual(['2027-01-15', '2027-02-15']);
  });

  it('moves the 31st to the last day of shorter months (February, leap years, 30-day months)', () => {
    const r = rule({ day_of_month: 31, start_date: '2027-01-31' });
    expect(dueDates(r, '2027-05-01')).toEqual(['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30']);
    expect(dueDates(rule({ day_of_month: 31, start_date: '2028-02-01' }), '2028-02-29')).toEqual(['2028-02-29']);
    expect(dueDates(rule({ day_of_month: 30, start_date: '2027-02-01' }), '2027-02-28')).toEqual(['2027-02-28']);
  });

  it('gives nothing new when it runs twice', () => {
    const first = dueDates(rule(), '2027-03-20');
    const afterRun = rule({ last_created_on: first[first.length - 1] });
    expect(dueDates(afterRun, '2027-03-20')).toEqual([]);
    expect(dueDates(afterRun, '2027-04-15')).toEqual(['2027-04-15']);
  });

  it('skips the day already created with the first transaction', () => {
    expect(dueDates(rule({ last_created_on: '2027-01-15' }), '2027-02-15')).toEqual(['2027-02-15']);
  });

  it('creates nothing while paused', () => {
    expect(dueDates(rule({ paused: true }), '2027-06-01')).toEqual([]);
  });

  it('does not back-fill the months missed while paused', () => {
    const resumed = rule({ last_created_on: resumedLastCreatedOn('2027-01-15', '2027-05-10') });
    expect(dueDates(resumed, '2027-05-10')).toEqual([]);
    expect(dueDates(resumed, '2027-05-15')).toEqual(['2027-05-15']);
    // due today is still created on resume
    expect(dueDates(rule({ last_created_on: resumedLastCreatedOn('2027-01-15', '2027-05-15') }), '2027-05-15')).toEqual(['2027-05-15']);
    // resuming never moves the date back
    expect(resumedLastCreatedOn('2027-06-15', '2027-05-10')).toBe('2027-06-15');
  });

  it('respects the start and end dates', () => {
    expect(dueDates(rule({ start_date: '2027-01-20' }), '2027-03-01')).toEqual(['2027-02-15']);
    expect(dueDates(rule({ end_date: '2027-02-15' }), '2027-06-01')).toEqual(['2027-01-15', '2027-02-15']);
    expect(dueDates(rule({ start_date: '2027-05-15' }), '2027-03-01')).toEqual([]);
  });

  it('catches up a long absence, at most MAX_CATCH_UP at a time', () => {
    const dates = dueDates(rule({ start_date: '2024-01-15' }), '2027-03-20');
    expect(dates).toHaveLength(MAX_CATCH_UP);
    expect(dates[0]).toBe('2024-01-15');
    expect(dueDates(rule({ start_date: '2024-01-15', last_created_on: dates[MAX_CATCH_UP - 1] }), '2027-03-20')[0]).toBe('2025-01-15');
  });
});

describe('nextDueDate', () => {
  it('is the next day after today', () => {
    expect(nextDueDate(rule({ last_created_on: '2027-01-15' }), '2027-01-20')).toBe('2027-02-15');
    expect(nextDueDate(rule({ day_of_month: 31, last_created_on: '2027-01-31' }), '2027-02-01')).toBe('2027-02-28');
    expect(nextDueDate(rule({ start_date: '2027-06-01' }), '2027-01-20')).toBe('2027-06-15');
  });
  it('is null once the rule has ended', () => {
    expect(nextDueDate(rule({ end_date: '2027-02-10' }), '2027-01-20')).toBeNull();
  });
});

describe('unpaidDueDates', () => {
  it('skips months where the salary is already recorded', () => {
    expect(unpaidDueDates(['2027-01-25', '2027-02-25', '2027-03-25'], ['2027-02-24', '2026-12-25'])).toEqual(['2027-01-25', '2027-03-25']);
    expect(unpaidDueDates(['2027-01-25'], [])).toEqual(['2027-01-25']);
  });
});
