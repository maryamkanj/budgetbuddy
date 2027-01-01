import { describe, expect, it } from 'vitest';
import { AggregateRow, avgDailySpending, bucketSeries, elapsedDays, rowsInBucket, savingSign, savingsRate, spendingByCategory, summarizeTotals } from './aggregates';

const row = (over: Partial<AggregateRow>): AggregateRow => ({
  bucket_start: '2026-11-01', type: 'Spending', category_label: 'Food', currency: 'USD', total: 0, tx_count: 1,
  ...over,
});

const RATE = 90000; // LBP per USD

describe('summarizeTotals', () => {
  it('returns zeros for no rows', () => {
    expect(summarizeTotals([], 'USD', RATE)).toEqual({ totalIncome: 0, totalSpending: 0, totalSaving: 0, netAmount: 0, savingsRate: null, count: 0 });
  });

  it('sums spending and saving across categories and counts rows', () => {
    const rows = [
      row({ total: 10.1, tx_count: 2 }),
      row({ category_label: 'Bills', total: 20.2, tx_count: 1 }),
      row({ type: 'Saving', category_label: 'Other', total: 50, tx_count: 3 }),
    ];
    // no income: net is what was overspent, and there is no savings rate
    expect(summarizeTotals(rows, 'USD', RATE)).toEqual({ totalIncome: 0, totalSpending: 30.3, totalSaving: 50, netAmount: -30.3, savingsRate: null, count: 6 });
  });

  it('net = income - spending; savings rate = saved / income; income rows are not counted', () => {
    const rows = [
      row({ type: 'Income', category_label: 'Salary', total: 2000, tx_count: 1 }),
      row({ type: 'Income', category_label: 'Salary', currency: 'LBP', total: 9_000_000, tx_count: 1 }), // 100 USD
      row({ total: 840.5, tx_count: 4 }),
      row({ type: 'Saving', category_label: 'Other', total: 420, tx_count: 1 }),
    ];
    expect(summarizeTotals(rows, 'USD', RATE)).toEqual({
      totalIncome: 2100, totalSpending: 840.5, totalSaving: 420, netAmount: 1259.5, savingsRate: 20, count: 5,
    });
    // the same in LBP: each currency group converted once
    expect(summarizeTotals(rows, 'LBP', RATE)).toMatchObject({ totalIncome: 189_000_000, totalSpending: 75_645_000, netAmount: 113_355_000 });
  });

  it('never counts a transfer between wallets (Saving) as spending, in totals or the category chart', () => {
    const rows = [
      row({ total: 40 }),
      row({ type: 'Saving', category_label: 'Food', total: 300 }), // a transfer filed under a name that is also a spending category
    ];
    expect(summarizeTotals(rows, 'USD', RATE)).toMatchObject({ totalSpending: 40, totalSaving: 300 });
    expect(spendingByCategory(rows, 'USD', RATE)).toEqual([{ category: 'Food', amount: 40, percentage: 100 }]);
  });

  it('converts mixed USD/LBP into the display currency, once per currency group', () => {
    const rows = [
      row({ total: 10 }),
      row({ currency: 'LBP', total: 45000 }),          // 0.50 USD
      row({ currency: 'LBP', category_label: 'Bills', total: 45000 }), // 0.50 USD
    ];
    expect(summarizeTotals(rows, 'USD', RATE).totalSpending).toBe(11);
    expect(summarizeTotals(rows, 'LBP', RATE).totalSpending).toBe(990000);
  });

  it('accepts numeric strings from the database and ignores garbage', () => {
    const rows = [row({ total: '12.34', tx_count: '2' }), row({ total: 'abc' as unknown as number, tx_count: 1 })];
    expect(summarizeTotals(rows, 'USD', RATE)).toMatchObject({ totalSpending: 12.34, count: 3 });
  });

  it('keeps cent precision over many small sums', () => {
    const rows = Array.from({ length: 1000 }, (_, i) => row({ category_label: `c${i}`, total: 0.1 }));
    expect(summarizeTotals(rows, 'USD', RATE).totalSpending).toBe(100);
  });
});

describe('spendingByCategory', () => {
  it('ignores saving rows, merges currencies per label, sorts by amount and gives shares', () => {
    const rows = [
      row({ category_label: 'Food', total: 30 }),
      row({ category_label: 'Food', currency: 'LBP', total: 900000 }), // +10 USD
      row({ category_label: 'Gym', total: 60 }),
      row({ type: 'Saving', category_label: 'Other', total: 999 }),
    ];
    expect(spendingByCategory(rows, 'USD', RATE)).toEqual([
      { category: 'Gym', amount: 60, percentage: 60 },
      { category: 'Food', amount: 40, percentage: 40 },
    ]);
  });

  it('returns an empty list with no spending', () => {
    expect(spendingByCategory([row({ type: 'Saving', total: 5 })], 'USD', RATE)).toEqual([]);
  });
});

describe('bucketSeries', () => {
  it('returns one entry per requested bucket, filling gaps with zero', () => {
    const rows = [
      row({ bucket_start: '2026-11-09', total: 5 }),
      row({ bucket_start: '2026-11-23', type: 'Saving', total: 7 }),
      row({ bucket_start: '2026-11-23', total: 3 }),
      row({ bucket_start: '2026-10-01', total: 100 }), // not requested
    ];
    expect(bucketSeries(rows, ['2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23'], 'USD', RATE)).toEqual([
      { bucket: '2026-11-02', income: 0, spending: 0, saving: 0 },
      { bucket: '2026-11-09', income: 0, spending: 5, saving: 0 },
      { bucket: '2026-11-16', income: 0, spending: 0, saving: 0 },
      { bucket: '2026-11-23', income: 0, spending: 3, saving: 7 },
    ]);
  });

  it('carries income per bucket', () => {
    const rows = [row({ bucket_start: '2026-11-01', type: 'Income', total: 1500 })];
    expect(bucketSeries(rows, ['2026-11-01'], 'USD', RATE)).toEqual([{ bucket: '2026-11-01', income: 1500, spending: 0, saving: 0 }]);
  });
});

describe('savingsRate', () => {
  it('is saved / income, one decimal', () => {
    expect(savingsRate(500, 2000)).toBe(25);
    expect(savingsRate(1, 3)).toBe(33.3);
    expect(savingsRate(2500, 2000)).toBe(125); // saved from earlier money too
  });
  it('is null without income (no division by zero)', () => {
    expect(savingsRate(100, 0)).toBeNull();
    expect(savingsRate(0, 0)).toBeNull();
    expect(savingsRate(100, -5)).toBeNull();
  });
});

describe('elapsedDays / avgDailySpending', () => {
  it('counts the days of the period that have passed, both ends included', () => {
    expect(elapsedDays('2027-01-01', '2027-01-31', '2027-01-01')).toBe(1);
    expect(elapsedDays('2027-01-01', '2027-01-31', '2027-01-10')).toBe(10);
    expect(elapsedDays('2026-12-01', '2026-12-31', '2027-01-10')).toBe(31); // last month: all of it
    expect(elapsedDays('2027-01-01', '2027-12-31', '2027-03-01')).toBe(60);
    expect(elapsedDays('2027-02-01', '2027-02-28', '2027-01-10')).toBe(1); // never below 1
  });
  it('divides spending by those days, rounded to the currency', () => {
    expect(avgDailySpending(100, 3, 'USD')).toBe(33.33);
    expect(avgDailySpending(1_000_000, 3, 'LBP')).toBe(333_333);
    expect(avgDailySpending(0, 10, 'USD')).toBe(0);
  });
});

describe('rowsInBucket', () => {
  it('filters by bucket start', () => {
    const rows = [row({ bucket_start: '2026-10-01' }), row({ bucket_start: '2026-11-01' })];
    expect(rowsInBucket(rows, '2026-11-01')).toHaveLength(1);
  });
});

describe('savingSign', () => {
  it('counts money into savings or investment as saved', () => {
    expect(savingSign('salary', 'savings')).toBe(1);
    expect(savingSign('cash', 'investment')).toBe(1);
  });

  it('counts money taken out of savings or investment as negative', () => {
    expect(savingSign('savings', 'salary')).toBe(-1);
    expect(savingSign('investment', 'cash')).toBe(-1);
  });

  it('ignores moves between everyday wallets and between savings wallets', () => {
    expect(savingSign('salary', 'cash')).toBe(0);
    expect(savingSign('cash', 'cash')).toBe(0);
    expect(savingSign('savings', 'investment')).toBe(0);
    expect(savingSign('investment', 'savings')).toBe(0);
  });

  it('treats an unknown wallet as everyday', () => {
    expect(savingSign(null, 'savings')).toBe(1);
    expect(savingSign('savings', undefined)).toBe(-1);
    expect(savingSign(undefined, null)).toBe(0);
  });
});

describe('saved = net transfers into savings', () => {
  const transfer = (total: number, saving_sign: number | null | undefined, over: Partial<AggregateRow> = {}) =>
    row({ type: 'Saving', category_label: 'Other', total, saving_sign, ...over });

  it('adds money in, subtracts money out, and ignores everyday moves', () => {
    const rows = [
      row({ type: 'Income', category_label: 'Salary', total: 2000 }),
      transfer(500, 1),  // Bank -> Savings
      transfer(100, -1), // Savings -> Bank
      transfer(300, 0),  // Bank -> Cash (ATM)
    ];
    expect(summarizeTotals(rows, 'USD', RATE)).toMatchObject({ totalSaving: 400, savingsRate: 20, totalSpending: 0, netAmount: 2000 });
  });

  it('can be negative when more left savings than went in, and the rate follows', () => {
    const rows = [row({ type: 'Income', category_label: 'Salary', total: 1000 }), transfer(150, -1)];
    expect(summarizeTotals(rows, 'USD', RATE)).toMatchObject({ totalSaving: -150, savingsRate: -15 });
  });

  it('gives no rate without income, even with money saved', () => {
    expect(summarizeTotals([transfer(50, 1)], 'USD', RATE)).toMatchObject({ totalSaving: 50, savingsRate: null });
  });

  it('converts each currency once, with the sign applied', () => {
    const rows = [transfer(100, 1), transfer(900_000, -1, { currency: 'LBP' })]; // +$100, -$10
    expect(summarizeTotals(rows, 'USD', RATE).totalSaving).toBe(90);
  });

  it('counts a row without a sign (before migration 012) as saved, like before', () => {
    expect(summarizeTotals([transfer(70, undefined), transfer(30, null)], 'USD', RATE).totalSaving).toBe(100);
  });

  it('still counts every transfer row in the count', () => {
    expect(summarizeTotals([transfer(10, 0, { tx_count: 2 }), transfer(5, 1)], 'USD', RATE)).toMatchObject({ totalSaving: 5, count: 3 });
  });

  it('applies the sign per bucket', () => {
    const rows = [transfer(40, 1, { bucket_start: '2026-11-02' }), transfer(60, -1, { bucket_start: '2026-11-09' }), transfer(80, 0, { bucket_start: '2026-11-09' })];
    expect(bucketSeries(rows, ['2026-11-02', '2026-11-09'], 'USD', RATE).map(b => b.saving)).toEqual([40, -60]);
  });
});
