import { Currency, DEFAULT_EXCHANGE_RATE, convertMoney } from '@/lib/utils/money';

export { DEFAULT_EXCHANGE_RATE };

export const convertToUSD = (amount: number, currency: Currency, rate: number = DEFAULT_EXCHANGE_RATE): number =>
  convertMoney(amount, currency, 'USD', rate);

export const formatCurrency = (amount: number, currency: string = 'USD'): string => {
  return new Intl.NumberFormat(currency === 'LBP' ? 'en-LB' : 'en-US', {
    style: 'currency',
    currency: currency,
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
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
