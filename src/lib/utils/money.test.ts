import { describe, expect, it } from 'vitest';
import {
  DEFAULT_EXCHANGE_RATE,
  convertMoney,
  nonNegative,
  resolveRate,
  roundMoney,
  safeRatioPct,
  sumMoney,
  toNumber,
} from './money';

describe('roundMoney', () => {
  it('rounds USD to 2 decimals and LBP to whole numbers', () => {
    expect(roundMoney(1.005, 'USD')).toBe(1.01);
    expect(roundMoney(2.345, 'USD')).toBe(2.35);
    expect(roundMoney(89699.58, 'LBP')).toBe(89700);
  });
  it('never returns -0 or NaN', () => {
    expect(Object.is(roundMoney(-0.001, 'USD'), -0)).toBe(false);
    expect(roundMoney(NaN)).toBe(0);
  });
  it('keeps the sign of negatives', () => {
    expect(roundMoney(-1.236, 'USD')).toBe(-1.24);
  });
});

describe('sumMoney', () => {
  it('sums ten 0.1 values to exactly 1', () => {
    expect(sumMoney(Array(10).fill(0.1))).toBe(1);
    expect(0.1 + 0.2).not.toBe(0.3); // the float problem this avoids
    expect(sumMoney([0.1, 0.2])).toBe(0.3);
  });
  it('handles empty, null and undefined input', () => {
    expect(sumMoney([])).toBe(0);
    expect(sumMoney([null, undefined, 5])).toBe(5);
  });
  it('supports subtraction through negatives', () => {
    expect(sumMoney([100, -33.33])).toBe(66.67);
  });
});

describe('convertMoney', () => {
  it('converts LBP to USD and back at the given rate', () => {
    expect(convertMoney(89699.58, 'LBP', 'USD', 89699.58)).toBe(1);
    expect(convertMoney(2, 'USD', 'LBP', 90000)).toBe(180000);
  });
  it('returns the same amount (rounded) for same currency', () => {
    expect(convertMoney(10.126, 'USD', 'USD')).toBe(10.13);
  });
  it('falls back to the default rate when the rate is invalid', () => {
    expect(convertMoney(DEFAULT_EXCHANGE_RATE, 'LBP', 'USD', 0)).toBe(1);
    expect(convertMoney(DEFAULT_EXCHANGE_RATE, 'LBP', 'USD', NaN)).toBe(1);
  });
});

describe('resolveRate / toNumber', () => {
  it('accepts numeric strings from system_config', () => {
    expect(resolveRate('90000')).toBe(90000);
  });
  it('rejects zero, negative, empty and garbage', () => {
    expect(resolveRate('0')).toBe(DEFAULT_EXCHANGE_RATE);
    expect(resolveRate(-5)).toBe(DEFAULT_EXCHANGE_RATE);
    expect(resolveRate(undefined)).toBe(DEFAULT_EXCHANGE_RATE);
    expect(resolveRate('abc')).toBe(DEFAULT_EXCHANGE_RATE);
  });
  it('coerces non-finite values to 0', () => {
    expect(toNumber(Infinity)).toBe(0);
    expect(toNumber(null)).toBe(0);
    expect(toNumber('12.5')).toBe(12.5);
  });
});

describe('safeRatioPct / nonNegative', () => {
  it('returns 0 for a zero or negative denominator (savings rate with zero income)', () => {
    expect(safeRatioPct(50, 0)).toBe(0);
    expect(safeRatioPct(50, -10)).toBe(0);
  });
  it('computes a normal percentage', () => {
    expect(safeRatioPct(25, 200)).toBe(12.5);
  });
  it('clamps negatives to zero', () => {
    expect(nonNegative(-5)).toBe(0);
    expect(nonNegative(5)).toBe(5);
  });
});
