import { describe, it, expect } from 'vitest';
import { getGoalEffectiveStatus, getDaysRemaining, getDeadlineStatus, storedGoalStatus, localToday } from './goals';

const TODAY = '2026-06-15';
const goal = (over: Partial<{ status: string; current_amount: number; target_amount: number; deadline: string | null }> = {}) => ({
  status: 'Active',
  current_amount: 0,
  target_amount: 100,
  deadline: '2026-12-31',
  ...over,
});

describe('getGoalEffectiveStatus', () => {
  it('is Active before the deadline with progress below target', () => {
    expect(getGoalEffectiveStatus(goal({ current_amount: 50 }), TODAY)).toBe('Active');
  });
  it('is Completed when current reaches target, even past the deadline', () => {
    expect(getGoalEffectiveStatus(goal({ current_amount: 100 }), TODAY)).toBe('Completed');
    expect(getGoalEffectiveStatus(goal({ current_amount: 150, deadline: '2026-01-01' }), TODAY)).toBe('Completed');
  });
  it('is Overdue when the deadline has passed and target is not met', () => {
    expect(getGoalEffectiveStatus(goal({ deadline: '2026-06-14' }), TODAY)).toBe('Overdue');
  });
  it('is not overdue on the deadline day itself (midnight edge)', () => {
    expect(getGoalEffectiveStatus(goal({ deadline: '2026-06-15' }), TODAY)).toBe('Active');
    expect(getGoalEffectiveStatus(goal({ deadline: '2026-06-15T00:00:00+00:00' }), TODAY)).toBe('Active');
  });
  it('keeps Failed only when explicitly marked', () => {
    expect(getGoalEffectiveStatus(goal({ status: 'Failed', current_amount: 100 }), TODAY)).toBe('Failed');
  });
  it('ignores a stale stored status', () => {
    // stored Completed but amount was lowered -> Active; stored Overdue but deadline moved -> Active
    expect(getGoalEffectiveStatus(goal({ status: 'Completed', current_amount: 10 }), TODAY)).toBe('Active');
    expect(getGoalEffectiveStatus(goal({ status: 'Overdue', deadline: '2027-01-01' }), TODAY)).toBe('Active');
  });
  it('does not shift by a day in timezones west of UTC', () => {
    // 2026-06-15 23:30 local time in any timezone -> local date is still the 15th
    const lateEvening = new Date(2026, 5, 15, 23, 30);
    expect(localToday(lateEvening)).toBe('2026-06-15');
    expect(getGoalEffectiveStatus(goal({ deadline: '2026-06-15' }), localToday(lateEvening))).toBe('Active');
  });
});

describe('storedGoalStatus', () => {
  it('never stores Overdue and treats a zero target as not completed', () => {
    expect(storedGoalStatus(0, 0)).toBe('Active');
    expect(storedGoalStatus('100.00', '100')).toBe('Completed');
    expect(storedGoalStatus(10, 100, true)).toBe('Failed');
  });
});

describe('deadline helpers', () => {
  it('counts whole days', () => {
    expect(getDaysRemaining(goal({ deadline: '2026-06-15' }), TODAY)).toBe(0);
    expect(getDaysRemaining(goal({ deadline: '2026-06-16' }), TODAY)).toBe(1);
    expect(getDaysRemaining(goal({ deadline: '2026-06-12' }), TODAY)).toBe(-3);
    expect(getDaysRemaining(goal({ deadline: null }), TODAY)).toBeNull();
  });
  it('labels the deadline', () => {
    expect(getDeadlineStatus(goal({ deadline: '2026-06-15' }), TODAY)).toBe('Due today');
    expect(getDeadlineStatus(goal({ deadline: '2026-06-13' }), TODAY)).toBe('2 days overdue');
  });
});
