import { describe, expect, it } from 'vitest';
import { calculateFinancialSummary, calculateGoalProgress } from './financial';
import type { Database } from '@/types/database';

type Tx = Database['public']['Tables']['transactions']['Row'];
type Goal = Database['public']['Tables']['goals']['Row'];

const tx = (over: Partial<Tx>): Tx => ({
  id: 'x', user_id: 'u', amount: 0, currency: 'USD', type: 'Spending', category: 'Food',
  user_category: null, note: null, date: '2026-01-01', created_at: '', updated_at: '',
  ...over,
} as unknown as Tx);

describe('calculateFinancialSummary', () => {
  it('returns zeros for empty input (no NaN)', () => {
    const s = calculateFinancialSummary([]);
    expect(s.totalSpending).toBe(0);
    expect(s.savingsRate).toBe(0);
  });

  it('sums many 0.1 amounts exactly', () => {
    const txs = Array.from({ length: 10 }, () => tx({ amount: 0.1 }));
    expect(calculateFinancialSummary(txs).totalSpending).toBe(1);
  });

  it('converts mixed currencies into the display currency', () => {
    const txs = [tx({ amount: 10, currency: 'USD' }), tx({ amount: 90000, currency: 'LBP' })];
    expect(calculateFinancialSummary(txs, 'USD', 90000).totalSpending).toBe(11);
    expect(calculateFinancialSummary(txs, 'LBP', 90000).totalSpending).toBe(990000);
  });

  it('computes savings rate and does not divide by zero with no outflow', () => {
    const txs = [tx({ type: 'Saving', amount: 25 }), tx({ type: 'Spending', amount: 75 })];
    expect(calculateFinancialSummary(txs).savingsRate).toBe(25);
    expect(calculateFinancialSummary([tx({ type: 'Saving', amount: 0 })]).savingsRate).toBe(0);
  });
});

describe('calculateGoalProgress', () => {
  it('handles zero targets without NaN', () => {
    expect(calculateGoalProgress([]).overallProgress).toBe(0);
  });
  it('converts LBP goals to USD', () => {
    const g = { status: 'Active', current_amount: 45000, target_amount: 90000, target_currency: 'LBP' } as unknown as Goal;
    const p = calculateGoalProgress([g], 90000);
    expect(p.totalTarget).toBe(1);
    expect(p.overallProgress).toBe(50);
  });
});
