import { Currency, DEFAULT_EXCHANGE_RATE, convertMoney } from '@/lib/utils/money';

export { DEFAULT_EXCHANGE_RATE };

export const convertToUSD = (amount: number, currency: Currency, rate: number = DEFAULT_EXCHANGE_RATE): number =>
  convertMoney(amount, currency, 'USD', rate);

/**
 * Whole amounts show no decimals ($173); amounts with cents keep them ($4.50),
 * so small entries never round to $0. LBP is always shown without decimals.
 */
export const formatCurrency = (amount: number, currency: string = 'USD'): string => {
  const hasCents = currency !== 'LBP' && Math.round(Math.abs(amount) * 100) % 100 !== 0;
  const digits = hasCents ? 2 : 0;
  return new Intl.NumberFormat(currency === 'LBP' ? 'en-LB' : 'en-US', {
    style: 'currency',
    currency: currency,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(amount);
};

/** Short form for chart axes: $1.2K, LBP 1.5M. Full amounts stay in tooltips and tables. */
export const formatCurrencyCompact = (amount: number, currency: string = 'USD'): string => {
  return new Intl.NumberFormat(currency === 'LBP' ? 'en-LB' : 'en-US', {
    style: 'currency',
    currency: currency,
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(amount);
};
