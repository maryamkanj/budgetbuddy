/**
 * Wallet balance maths, pure and shared by the UI and tests.
 *
 * Balance = opening_balance + income + transfers in - spending - transfers out.
 * Always computed, never stored. The database computes the same thing in
 * get_wallet_balances() (supabase/migrations/006_wallets.sql); keep them in step.
 *
 * Every amount is already in its wallet's currency: a transaction's currency
 * equals its wallet's, and a transfer's to_amount is in the target wallet's
 * currency. So balances need no conversion; only totalInCurrency converts.
 */
import type { Database } from '@/types/database'
import { convertMoney, sumMoney, toNumber, type Currency } from '@/lib/utils/money'

export type Wallet = Database['public']['Tables']['wallets']['Row']
export type WalletKind = Wallet['kind']
export type WalletWithBalance = Wallet & { balance: number }

type Txn = Database['public']['Tables']['transactions']['Row']
export type WalletTxn = Pick<Txn, 'type' | 'amount' | 'wallet_id' | 'to_wallet_id' | 'to_amount'>

/** How one transaction changes one wallet's balance (0 when it does not touch it). */
export function walletDelta(walletId: string, t: WalletTxn): number {
  let delta = 0
  if (t.wallet_id === walletId) {
    delta += t.type === 'Income' ? toNumber(t.amount) : -toNumber(t.amount)
  }
  if (t.type === 'Saving' && t.to_wallet_id === walletId) {
    delta += toNumber(t.to_amount ?? t.amount)
  }
  return delta
}

/** Balance of every wallet (archived ones included), keyed by wallet id. */
export function computeWalletBalances(
  wallets: ReadonlyArray<Pick<Wallet, 'id' | 'opening_balance'>>,
  transactions: ReadonlyArray<WalletTxn>
): Map<string, number> {
  const parts = new Map<string, number[]>()
  for (const w of wallets) parts.set(w.id, [toNumber(w.opening_balance)])
  for (const t of transactions) {
    for (const id of new Set([t.wallet_id, t.to_wallet_id])) {
      if (id) parts.get(id)?.push(walletDelta(id, t))
    }
  }
  const out = new Map<string, number>()
  for (const [id, list] of parts) out.set(id, sumMoney(list))
  return out
}

/** Joins the get_wallet_balances() rows onto the wallet rows (missing balance = opening balance). */
export function withBalances(
  wallets: ReadonlyArray<Wallet>,
  balances: ReadonlyArray<{ wallet_id: string; balance: number | string }>
): WalletWithBalance[] {
  const byId = new Map(balances.map((b) => [b.wallet_id, toNumber(b.balance)]))
  return wallets.map((w) => ({ ...w, balance: byId.get(w.id) ?? toNumber(w.opening_balance) }))
}

/** Wallets that can be picked for a new transaction (not archived). */
export function activeWallets<T extends Pick<Wallet, 'archived_at'>>(wallets: ReadonlyArray<T>): T[] {
  return wallets.filter((w) => w.archived_at === null)
}

/**
 * The wallet the database would pick when none is given (default_wallet_id):
 * spend/income -> oldest salary wallet, else oldest cash wallet;
 * save         -> oldest savings wallet, else oldest investment wallet.
 * Undefined when there is none (the database would then create one).
 */
export function defaultWalletFor<T extends Pick<Wallet, 'id' | 'kind' | 'currency' | 'archived_at' | 'created_at'>>(
  wallets: ReadonlyArray<T>,
  currency: Currency,
  purpose: 'spend' | 'save'
): T | undefined {
  const order: WalletKind[] = purpose === 'save' ? ['savings', 'investment'] : ['salary', 'cash']
  const candidates = activeWallets(wallets).filter((w) => w.currency === currency && order.includes(w.kind))
  return candidates.sort((a, b) =>
    order.indexOf(a.kind) - order.indexOf(b.kind) ||
    a.created_at.localeCompare(b.created_at) ||
    a.id.localeCompare(b.id)
  )[0]
}

/**
 * Wallets a transfer from `fromId` can go to: the others in use (or the current
 * target of an edited row), savings and investment first, then the same
 * currency, then the oldest.
 */
export function transferTargets<T extends Pick<Wallet, 'id' | 'kind' | 'currency' | 'archived_at' | 'created_at'>>(
  wallets: ReadonlyArray<T>,
  fromId: string,
  fromCurrency: Currency,
  keepId?: string | null
): T[] {
  const rank = (w: T) => (w.kind === 'savings' ? 0 : w.kind === 'investment' ? 1 : 2)
  return wallets
    .filter((w) => w.id !== fromId && (w.archived_at === null || w.id === keepId))
    .sort((a, b) =>
      rank(a) - rank(b) ||
      Number(a.currency !== fromCurrency) - Number(b.currency !== fromCurrency) ||
      a.created_at.localeCompare(b.created_at) ||
      a.id.localeCompare(b.id))
}

/** What lands in the target wallet at the app rate (the form lets the user correct it). */
export function suggestedToAmount(amount: number, from: Currency, to: Currency, rate: number): number {
  return convertMoney(amount, from, to, rate)
}

/**
 * The wallet fields of a transfer: to_amount only when the currencies differ
 * (for the same currency the database copies the amount).
 */
export function transferFields(
  from: Pick<Wallet, 'id' | 'currency'>,
  to: Pick<Wallet, 'id' | 'currency'>,
  toAmount: number | null
): { wallet_id: string; to_wallet_id: string; to_amount: number | null } {
  return {
    wallet_id: from.id,
    to_wallet_id: to.id,
    to_amount: from.currency === to.currency ? null : toAmount,
  }
}

/** True when this amount leaving the wallet takes it below zero (allowed, but warned about). */
export function goesBelowZero(balance: number, outgoing: number): boolean {
  return sumMoney([balance, -toNumber(outgoing)]) < 0
}

/** Sum of the wallets' balances in one currency (each converted once, then added exactly). */
export function totalInCurrency(
  wallets: ReadonlyArray<Pick<WalletWithBalance, 'balance' | 'currency'>>,
  display: Currency,
  rate: number
): number {
  return sumMoney(wallets.map((w) => convertMoney(w.balance, w.currency, display, rate)))
}

/** Wallets that count toward the plan limit: in use and made by the user. */
export function countedWallets<T extends Pick<Wallet, 'archived_at' | 'system_created'>>(wallets: ReadonlyArray<T>): number {
  return wallets.filter((w) => w.archived_at === null && !w.system_created).length
}

export const WALLET_KIND_LABEL: Record<WalletKind, string> = {
  salary: 'Salary',
  cash: 'Cash',
  savings: 'Savings',
  investment: 'Investment',
}
