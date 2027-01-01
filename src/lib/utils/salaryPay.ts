/**
 * Salary payment dates and "this pay" numbers. Pure, date-only strings
 * ('YYYY-MM-DD', compared as text), see src/lib/utils/date.ts.
 */
import { addDays, monthRange } from '@/lib/utils/date'
import { sumMoney, toNumber } from '@/lib/utils/money'

export interface PaymentLike {
  id: string
  date: string
  amount: number
  created_at: string
}

/** A recorded salary payment: an Income transaction with salary_id set. */
export interface SalaryPayment extends PaymentLike {
  salary_id: string
  wallet_id: string
  note: string | null
}

/** The most recent payment (latest date, then latest entered), or null. */
export function latestPayment<T extends PaymentLike>(payments: readonly T[]): T | null {
  let best: T | null = null
  for (const p of payments) {
    if (!best || p.date > best.date || (p.date === best.date && p.created_at > best.created_at)) best = p
  }
  return best
}

/** Payments cannot be recorded for a day that has not come yet. */
export function isFutureDate(date: string, today: string): boolean {
  return date > today
}

/** The pay day in the month of `date`, moved to the last day for short months (31 -> Feb 28). */
export function payDayInMonth(date: string, payDay: number): string {
  const { from, to } = monthRange(date)
  const lastDay = Number(to.slice(8, 10))
  return `${from.slice(0, 8)}${String(Math.min(payDay, lastDay)).padStart(2, '0')}`
}

/**
 * When the next payment is expected: this month's pay day if it is still ahead
 * and this month has not been paid yet, otherwise next month's.
 */
export function nextPayDate(payDay: number, today: string, lastPaymentDate: string | null = null): string {
  const thisMonth = payDayInMonth(today, payDay)
  const paidThisMonth = lastPaymentDate !== null && lastPaymentDate >= monthRange(today).from
  if (thisMonth >= today && !paidThisMonth) return thisMonth
  const nextMonthStart = addDays(monthRange(today).to, 1)
  return payDayInMonth(nextMonthStart, payDay)
}

export interface WalletFlow {
  income: number | string
  spending: number | string
  transfers_in: number | string
  transfers_out: number | string
}

export interface ThisPay {
  receivedOn: string
  received: number
  /** Spending plus money moved out of the wallet since the pay day (inclusive) */
  spentSince: number
  /** The wallet's balance now (leftovers from earlier pays included) */
  leftNow: number
}

export function thisPaySummary(last: PaymentLike | null, flow: WalletFlow | null, walletBalance: number | null): ThisPay | null {
  if (!last) return null
  const spentSince = flow ? sumMoney([toNumber(flow.spending), toNumber(flow.transfers_out)]) : 0
  return { receivedOn: last.date, received: toNumber(last.amount), spentSince, leftNow: toNumber(walletBalance) }
}

/** A wallet name for a new salary that does not clash with a wallet in use (case-insensitive). */
export function uniqueWalletName(base: string, taken: readonly string[]): string {
  const root = (base.trim() || 'Salary').slice(0, 45).trim()
  const used = new Set(taken.map((n) => n.toLowerCase()))
  if (!used.has(root.toLowerCase())) return root
  for (let n = 2; ; n++) {
    const name = `${root} ${n}`
    if (!used.has(name.toLowerCase())) return name
  }
}
