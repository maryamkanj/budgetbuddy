import { describe, expect, it } from 'vitest';
import { AggregateRow, bucketSeries, rowsInBucket, spendingByCategory, summarizeTotals } from './aggregates';

const row = (over: Partial<AggregateRow>): AggregateRow => ({
  bucket_start: '2026-11-01', type: 'Spending', category_label: 'Food', currency: 'USD', total: 0, tx_count: 1,
  ...over,
});

const RATE = 90000; // LBP per USD

describe('summarizeTotals', () => {
  it('returns zeros for no rows', () => {
    expect(summarizeTotals([], 'USD', RATE)).toEqual({ totalSpending: 0, totalSaving: 0, netAmount: 0, count: 0 });
  });

  it('sums spending and saving across categories and counts rows', () => {
    const rows = [
      row({ total: 10.1, tx_count: 2 }),
      row({ category_label: 'Bills', total: 20.2, tx_count: 1 }),
      row({ type: 'Saving', category_label: 'Other', total: 50, tx_count: 3 }),
    ];
    expect(summarizeTotals(rows, 'USD', RATE)).toEqual({ totalSpending: 30.3, totalSaving: 50, netAmount: 19.7, count: 6 });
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
      { bucket: '2026-11-02', spending: 0, saving: 0 },
      { bucket: '2026-11-09', spending: 5, saving: 0 },
      { bucket: '2026-11-16', spending: 0, saving: 0 },
      { bucket: '2026-11-23', spending: 3, saving: 7 },
    ]);
  });
});

describe('rowsInBucket', () => {
  it('filters by bucket start', () => {
    const rows = [row({ bucket_start: '2026-10-01' }), row({ bucket_start: '2026-11-01' })];
    expect(rowsInBucket(rows, '2026-11-01')).toHaveLength(1);
  });
});
