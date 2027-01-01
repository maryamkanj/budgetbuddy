import { describe, it, expect } from 'vitest';
import { budgetPct, budgetPeriodStart, budgetStatus, buildBudgets, sortByFullest, type BudgetAllocation, type BudgetSalary, type SpendingRow } from './budgets';
import { budgetCategoryOptions, allocationOptionValue } from './allocations';
import { colorsBySize, CHART_COLORS, OTHER_COLOR } from './chartPalette';

const TODAY = '2027-01-20';
const salary: BudgetSalary = { id: 's1', salary_name: 'Job', base_salary: 2000, currency: 'USD', wallet_id: 'w1' };
const food: BudgetAllocation = { id: 'a1', salary_id: 's1', category: 'Food', category_id: 'c-food', percentage: 30 }; // $600
const spend = (amount: number, date = '2027-01-10', category_id = 'c-food', wallet_id = 'w1'): SpendingRow => ({ wallet_id, category_id, date, amount });

describe('budgetStatus', () => {
  it('is ok under 80%', () => {
    expect(budgetStatus(0, 600)).toBe('ok');
    expect(budgetStatus(479.99, 600)).toBe('ok');
  });
  it('turns amber at exactly 80% and stays amber up to 100%', () => {
    expect(budgetStatus(480, 600)).toBe('warning');
    expect(budgetStatus(600, 600)).toBe('warning');
  });
  it('turns red over 100%', () => {
    expect(budgetStatus(600.01, 600)).toBe('over');
  });
  it('handles a zero budget', () => {
    expect(budgetStatus(0, 0)).toBe('ok');
    expect(budgetStatus(5, 0)).toBe('over');
  });
});

describe('budgetPct', () => {
  it('rounds to whole percent and can pass 100', () => {
    expect(budgetPct(450, 600)).toBe(75);
    expect(budgetPct(750, 600)).toBe(125);
    expect(budgetPct(0, 600)).toBe(0);
  });
});

describe('budgetPeriodStart', () => {
  it('starts at the last payment', () => {
    expect(budgetPeriodStart('2026-12-28', TODAY)).toBe('2026-12-28');
  });
  it('falls back to the 1st of this month without a payment or with a future one', () => {
    expect(budgetPeriodStart(null, TODAY)).toBe('2027-01-01');
    expect(budgetPeriodStart('2027-01-25', TODAY)).toBe('2027-01-01');
  });
});

describe('buildBudgets', () => {
  const build = (spending: SpendingRow[], payments = new Map<string, string>()) =>
    buildBudgets([salary], [food], payments, spending, TODAY);

  it('compares spent with planned', () => {
    const [b] = build([spend(200), spend(250)]);
    expect(b).toMatchObject({ category: 'Food', planned: 600, spent: 450, pct: 75, status: 'ok', from: '2027-01-01' });
  });

  it('shows over budget', () => {
    const [b] = build([spend(500), spend(150.5)]);
    expect(b).toMatchObject({ spent: 650.5, pct: 108, status: 'over' });
  });

  it('counts zero with no spending', () => {
    const [b] = build([]);
    expect(b).toMatchObject({ spent: 0, planned: 600, pct: 0, status: 'ok' });
  });

  it('counts only this pay period, this wallet and this category', () => {
    const [b] = build(
      [spend(100, '2027-01-05'), spend(40, '2027-01-04'), spend(70, '2027-01-10', 'c-other'), spend(80, '2027-01-10', 'c-food', 'w2'), spend(90, '2027-01-21')],
      new Map([['s1', '2027-01-05']])
    );
    expect(b).toMatchObject({ spent: 100, from: '2027-01-05' });
  });

  it('skips plan lines and salaries without a wallet', () => {
    const savings: BudgetAllocation = { id: 'a2', salary_id: 's1', category: 'Savings', category_id: null, percentage: 20 };
    expect(buildBudgets([salary], [savings], new Map(), [], TODAY)).toEqual([]);
    expect(buildBudgets([{ ...salary, wallet_id: null }], [food], new Map(), [], TODAY)).toEqual([]);
  });

  it('sorts fullest first', () => {
    const rent: BudgetAllocation = { id: 'a3', salary_id: 's1', category: 'Housing', category_id: 'c-house', percentage: 10 }; // $200
    const budgets = buildBudgets([salary], [food, rent], new Map(), [spend(60), spend(190, '2027-01-10', 'c-house')], TODAY);
    expect(sortByFullest(budgets).map(b => b.category)).toEqual(['Housing', 'Food']);
  });
});

describe('budgetCategoryOptions', () => {
  const cats = [
    { id: 'sys-food', name: 'Food', kind: 'expense', user_id: null },
    { id: 'own-food', name: 'food', kind: 'expense', user_id: 'u1' },
    { id: 'sys-housing', name: 'Housing', kind: 'allocation', user_id: null },
    { id: 'sys-salary', name: 'Salary', kind: 'income', user_id: null },
  ];
  it('lists spending categories (own first) then plan-only lines', () => {
    expect(budgetCategoryOptions(cats)).toEqual([
      { value: 'own-food', label: 'food', categoryId: 'own-food' },
      { value: 'plan:Savings', label: 'Savings', categoryId: null },
      { value: 'plan:Investments', label: 'Investments', categoryId: null },
    ]);
  });
  it('maps an allocation back to its option', () => {
    expect(allocationOptionValue({ category: 'Food', category_id: 'sys-food' })).toBe('sys-food');
    expect(allocationOptionValue({ category: 'Savings', category_id: null })).toBe('plan:Savings');
  });
});

describe('colorsBySize', () => {
  it('gives the palette to the 5 largest and Other to the rest, never cycling', () => {
    const items = [5, 30, 10, 20, 15, 12, 8].map((size, i) => ({ id: `i${i}`, size }));
    const colors = colorsBySize(items, i => i.id, i => i.size);
    expect(colors.get('i1')).toBe(CHART_COLORS[0]);
    expect(colors.get('i3')).toBe(CHART_COLORS[1]);
    expect(colors.get('i4')).toBe(CHART_COLORS[2]);
    expect(colors.get('i5')).toBe(CHART_COLORS[3]);
    expect(colors.get('i2')).toBe(CHART_COLORS[4]);
    expect(colors.get('i6')).toBe(OTHER_COLOR);
    expect(colors.get('i0')).toBe(OTHER_COLOR);
  });
});
