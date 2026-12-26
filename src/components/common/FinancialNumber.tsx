import { cn } from "@/lib/utils";
import { formatCurrency } from "@/lib/utils/financial";

interface FinancialNumberProps {
  amount: number;
  currency?: 'USD' | 'LBP' | string;
  className?: string;
  showSign?: boolean;
}

export function FinancialNumber({ amount, currency = 'USD', className, showSign = false }: FinancialNumberProps) {
  const isPositive = amount > 0;
  const isNegative = amount < 0;

  const formattedAmount = formatCurrency(Math.abs(amount), currency);

  return (
    <span
      className={cn(
        "font-mono font-bold transition-colors",
        isPositive ? "text-brand-blue" : "text-foreground",
        className
      )}
    >
      {showSign && isPositive && '+'}
      {showSign && isNegative && '-'}
      {!showSign && isNegative && '-'}
      {formattedAmount}
    </span>
  );
}
