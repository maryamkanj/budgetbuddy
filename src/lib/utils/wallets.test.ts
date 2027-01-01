import { describe, expect, it } from 'vitest'
import { computeWalletBalances, countedWallets, defaultWalletFor, goesBelowZero, totalInCurrency, walletDelta, withBalances, type Wallet, type WalletTxn } from './wallets'

const wallet = (id: string, over: Partial<Wallet> = {}): Wallet => ({
  id,
  user_id: 'u1',
  name: id,
  kind: 'cash',
  currency: 'USD',
  opening_balance: 0,
  system_created: false,
  archived_at: null,
  created_at: '2027-01-01T00:00:00Z',
  updated_at: '2027-01-01T00:00:00Z',
  ...over,
})

const spend = (wallet_id: string, amount: number): WalletTxn =>
  ({ type: 'Spending', amount, wallet_id, to_wallet_id: null, to_amount: null })
const income = (wallet_id: string, amount: number): WalletTxn =>
  ({ type: 'Income', amount, wallet_id, to_wallet_id: null, to_amount: null })
const transfer = (from: string, to: string, amount: number, to_amount = amount): WalletTxn =>
  ({ type: 'Saving', amount, wallet_id: from, to_wallet_id: to, to_amount })

describe('computeWalletBalances', () => {
  it('starts from the opening balance', () => {
    const b = computeWalletBalances([wallet('a', { opening_balance: 250.5 })], [])
    expect(b.get('a')).toBe(250.5)
  })

  it('adds income and subtracts spending', () => {
    const b = computeWalletBalances([wallet('a', { opening_balance: 100 })], [income('a', 1000), spend('a', 30.1), spend('a', 0.2)])
    expect(b.get('a')).toBe(1069.7)
  })

  it('moves a transfer out of one wallet and into the other', () => {
    const b = computeWalletBalances([wallet('a', { opening_balance: 500 }), wallet('s')], [transfer('a', 's', 200)])
    expect(b.get('a')).toBe(300)
    expect(b.get('s')).toBe(200)
  })

  it('credits the received amount on a cross-currency transfer', () => {
    const b = computeWalletBalances(
      [wallet('usd', { opening_balance: 100 }), wallet('lbp', { currency: 'LBP' })],
      [transfer('usd', 'lbp', 10, 895_000)]
    )
    expect(b.get('usd')).toBe(90)
    expect(b.get('lbp')).toBe(895_000)
  })

  it('goes below zero without clamping (overspending is allowed)', () => {
    const b = computeWalletBalances([wallet('a', { opening_balance: 10 })], [spend('a', 25)])
    expect(b.get('a')).toBe(-15)
  })

  it('still computes archived wallets and ignores other wallets', () => {
    const b = computeWalletBalances(
      [wallet('old', { opening_balance: 40, archived_at: '2027-01-02T00:00:00Z' })],
      [spend('old', 15), spend('elsewhere', 99)]
    )
    expect(b.get('old')).toBe(25)
    expect(b.has('elsewhere')).toBe(false)
  })

  it('stays exact over many small amounts', () => {
    const b = computeWalletBalances([wallet('a')], Array.from({ length: 1000 }, () => income('a', 0.1)))
    expect(b.get('a')).toBe(100)
  })
})

describe('walletDelta', () => {
  it('is zero for a wallet the transaction does not touch', () => {
    expect(walletDelta('x', spend('a', 5))).toBe(0)
  })
  it('falls back to amount when a same-currency transfer has no to_amount', () => {
    expect(walletDelta('s', { ...transfer('a', 's', 7), to_amount: null })).toBe(7)
  })
})

describe('withBalances', () => {
  it('uses the opening balance when the RPC returned no row', () => {
    const rows = withBalances([wallet('a', { opening_balance: 12 }), wallet('b')], [{ wallet_id: 'b', balance: '3.50' }])
    expect(rows.map((r) => r.balance)).toEqual([12, 3.5])
  })
})

describe('defaultWalletFor', () => {
  const list = [
    wallet('cash-usd', { kind: 'cash', created_at: '2026-01-01T00:00:00Z' }),
    wallet('salary-new', { kind: 'salary', created_at: '2026-06-01T00:00:00Z' }),
    wallet('salary-old', { kind: 'salary', created_at: '2026-03-01T00:00:00Z' }),
    wallet('salary-archived', { kind: 'salary', created_at: '2025-01-01T00:00:00Z', archived_at: '2026-01-01T00:00:00Z' }),
    wallet('invest', { kind: 'investment' }),
    wallet('lbp', { kind: 'cash', currency: 'LBP' }),
  ]

  it('prefers the oldest salary wallet in use for spending', () => {
    expect(defaultWalletFor(list, 'USD', 'spend')?.id).toBe('salary-old')
  })
  it('falls back to cash, then to nothing', () => {
    expect(defaultWalletFor(list, 'LBP', 'spend')?.id).toBe('lbp')
    expect(defaultWalletFor(list, 'LBP', 'save')).toBeUndefined()
  })
  it('uses an investment wallet for saving when there is no savings wallet', () => {
    expect(defaultWalletFor(list, 'USD', 'save')?.id).toBe('invest')
  })
})

describe('goesBelowZero', () => {
  it('is true only when the result is negative', () => {
    expect(goesBelowZero(10, 10)).toBe(false)
    expect(goesBelowZero(10, 10.01)).toBe(true)
  })
})

describe('totalInCurrency', () => {
  it('converts each wallet once and adds them up', () => {
    const rows = [{ balance: 100.1, currency: 'USD' as const }, { balance: 895_000, currency: 'LBP' as const }, { balance: -20, currency: 'USD' as const }]
    expect(totalInCurrency(rows, 'USD', 89_500)).toBe(90.1)
    expect(totalInCurrency([], 'USD', 89_500)).toBe(0)
  })
})

describe('countedWallets', () => {
  it('skips archived and system-made wallets', () => {
    expect(countedWallets([
      wallet('a'),
      wallet('b', { system_created: true }),
      wallet('c', { archived_at: '2027-01-02T00:00:00Z' }),
    ])).toBe(1)
  })
})
