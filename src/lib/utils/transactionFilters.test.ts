import { describe, it, expect } from 'vitest';
import { escapeLike, filtersToQuery, hasFilters, matchesFilters, parseTransactionFilters, MAX_SEARCH_LENGTH } from './transactionFilters';

const WALLET = '11111111-2222-4333-8444-555555555555';
const CATEGORY = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';

const parse = (query: string) => parseTransactionFilters(new URLSearchParams(query));

describe('parseTransactionFilters', () => {
  it('reads every filter', () => {
    expect(parse(`from=2027-01-01&to=2027-01-31&type=spending&category=${CATEGORY}&wallet=${WALLET}&q=%20coffee%20`)).toEqual({
      from: '2027-01-01', to: '2027-01-31', type: 'Spending', category: CATEGORY, wallet: WALLET, q: 'coffee',
    });
  });

  it('returns nothing for an empty or missing query', () => {
    expect(parse('')).toEqual({});
    expect(parseTransactionFilters(null)).toEqual({});
    expect(hasFilters(parse('period=year'))).toBe(false);
  });

  it('drops invalid values and keeps the rest', () => {
    expect(parse(`from=2027-02-30&to=yesterday&type=refund&category=1&wallet=${WALLET}'--&q=%20%20`)).toEqual({});
    expect(parse(`from=bad&wallet=${WALLET}`)).toEqual({ wallet: WALLET });
  });

  it('reads type=transfer, and type=saving from old links, as a transfer', () => {
    expect(parse('type=transfer')).toEqual({ type: 'Saving' });
    expect(parse('type=Saving')).toEqual({ type: 'Saving' });
  });

  it('accepts any case for the type and swaps a reversed range', () => {
    expect(parse('type=INCOME')).toEqual({ type: 'Income' });
    expect(parse('from=2027-03-01&to=2027-01-01')).toEqual({ from: '2027-01-01', to: '2027-03-01' });
  });

  it('reads a plain object (Next.js searchParams), taking the first of repeated values', () => {
    expect(parseTransactionFilters({ type: ['saving', 'income'], q: 42, wallet: WALLET.toUpperCase() })).toEqual({ type: 'Saving', wallet: WALLET });
  });

  it('squeezes spaces and caps the search length', () => {
    expect(parse('q=a%20%20%20b')).toEqual({ q: 'a b' });
    expect(parse(`q=${'x'.repeat(150)}`).q).toHaveLength(MAX_SEARCH_LENGTH);
  });
});

describe('filtersToQuery', () => {
  it('round-trips and keeps other params', () => {
    const filters = { from: '2027-01-01', type: 'Saving' as const, wallet: WALLET, q: 'rent & bills' };
    const query = filtersToQuery(filters, 'period=year&q=old');
    expect(query).toBe(`?period=year&from=2027-01-01&type=transfer&wallet=${WALLET}&q=rent+%26+bills`);
    expect(parse(query.slice(1))).toEqual(filters);
  });

  it('clears every filter but nothing else', () => {
    expect(filtersToQuery({}, `period=year&wallet=${WALLET}&type=income`)).toBe('?period=year');
    expect(filtersToQuery({})).toBe('');
  });
});

describe('escapeLike', () => {
  it('escapes wildcards', () => {
    expect(escapeLike('50%_off\\')).toBe('50\\%\\_off\\\\');
  });
});

describe('matchesFilters', () => {
  const t = { date: '2027-01-10', type: 'Saving', category_id: CATEGORY, wallet_id: 'w-from', to_wallet_id: WALLET, note: 'To the Rainy Day fund' };
  it('matches the wallet money leaves or enters', () => {
    expect(matchesFilters(t, { wallet: WALLET })).toBe(true);
    expect(matchesFilters(t, { wallet: 'w-from' })).toBe(true);
    expect(matchesFilters(t, { wallet: 'other' })).toBe(false);
  });
  it('checks dates (inclusive), type, category and note', () => {
    expect(matchesFilters(t, { from: '2027-01-10', to: '2027-01-10' })).toBe(true);
    expect(matchesFilters(t, { from: '2027-01-11' })).toBe(false);
    expect(matchesFilters(t, { type: 'Spending' })).toBe(false);
    expect(matchesFilters(t, { category: 'x' })).toBe(false);
    expect(matchesFilters(t, { q: 'rainy day' })).toBe(true);
    expect(matchesFilters({ ...t, note: null }, { q: 'rainy' })).toBe(false);
  });
});
