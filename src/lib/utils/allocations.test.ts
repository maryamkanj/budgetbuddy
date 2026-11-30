import { describe, it, expect } from 'vitest';
import { allocationAmount, fitsWithinSalary, remainingPercentage, totalAllocatedPercentage } from './allocations';

const allocs = (...pcts: number[]) => pcts.map((percentage, i) => ({ id: `a${i}`, percentage }));

describe('allocation percentage cap', () => {
  it('allows exactly 100%', () => {
    expect(fitsWithinSalary(allocs(33.33, 33.33), 33.34)).toBe(true);
    expect(fitsWithinSalary(allocs(50, 25), 25)).toBe(true);
  });
  it('rejects 100.01%', () => {
    expect(fitsWithinSalary(allocs(50, 25), 25.01)).toBe(false);
    expect(fitsWithinSalary(allocs(100), 0.01)).toBe(false);
  });
  it('frees the space after a delete so the same allocation can be re-added', () => {
    const full = allocs(60, 40);
    expect(fitsWithinSalary(full, 40)).toBe(false);
    const afterDelete = full.filter(a => a.id !== 'a1');
    expect(remainingPercentage(afterDelete)).toBe(40);
    expect(fitsWithinSalary(afterDelete, 40)).toBe(true);
  });
  it('excludes the allocation being edited', () => {
    const list = allocs(60, 40);
    expect(fitsWithinSalary(list, 40, 'a1')).toBe(true);
    expect(fitsWithinSalary(list, 40.5, 'a1')).toBe(false);
    expect(totalAllocatedPercentage(list, 'a0')).toBe(40);
  });
  it('sums string percentages from the DB without float drift', () => {
    expect(totalAllocatedPercentage([{ percentage: '0.1' }, { percentage: '0.2' }])).toBe(0.3);
  });
});

describe('allocationAmount', () => {
  it('rounds USD to cents and LBP to whole pounds', () => {
    expect(allocationAmount(1000, 33.33, 'USD')).toBe(333.3);
    expect(allocationAmount(999.99, 12.5, 'USD')).toBe(125);
    expect(allocationAmount(45_000_000, 33.33, 'LBP')).toBe(14_998_500);
    expect(allocationAmount(1_000_001, 50, 'LBP')).toBe(500_001);
  });
  it('follows the salary when the base changes', () => {
    expect(allocationAmount(2000, 25, 'USD')).toBe(500);
    expect(allocationAmount(2500, 25, 'USD')).toBe(625);
  });
});
