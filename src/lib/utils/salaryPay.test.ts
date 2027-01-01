import { describe, expect, it } from 'vitest'
import {
  isDisposableSalaryWallet, isFutureDate, latestPayment, matchingSalaryWallet, nextPayDate, payDayInMonth,
  salaryDeletedMessage, thisPaySummary, uniqueWalletName,
} from './salaryPay'

const pay = (id: string, date: string, amount = 1000, created_at = `${date}T10:00:00Z`) => ({ id, date, amount, created_at })

describe('latestPayment', () => {
  it('is null when nothing was paid yet', () => {
    expect(latestPayment([])).toBeNull()
  })
  it('picks the latest date, then the one entered last', () => {
    expect(latestPayment([pay('a', '2026-11-25'), pay('b', '2026-12-25'), pay('c', '2026-10-25')])?.id).toBe('b')
    expect(latestPayment([pay('a', '2026-12-25', 1, '2026-12-25T09:00:00Z'), pay('b', '2026-12-25', 1, '2026-12-26T09:00:00Z')])?.id).toBe('b')
  })
})

describe('isFutureDate', () => {
  it('rejects tomorrow, accepts today and the past', () => {
    expect(isFutureDate('2027-01-02', '2027-01-01')).toBe(true)
    expect(isFutureDate('2027-01-01', '2027-01-01')).toBe(false)
    expect(isFutureDate('2026-12-31', '2027-01-01')).toBe(false)
  })
})

describe('payDayInMonth / nextPayDate', () => {
  it('moves the 31st to the last day of short months', () => {
    expect(payDayInMonth('2027-02-10', 31)).toBe('2027-02-28')
    expect(payDayInMonth('2028-02-10', 31)).toBe('2028-02-29')
    expect(payDayInMonth('2027-04-01', 31)).toBe('2027-04-30')
  })
  it('expects this month when the day is still ahead and unpaid', () => {
    expect(nextPayDate(25, '2027-01-10')).toBe('2027-01-25')
    expect(nextPayDate(25, '2027-01-25')).toBe('2027-01-25')
  })
  it('moves to next month once the day passed or this month is paid', () => {
    expect(nextPayDate(25, '2027-01-26')).toBe('2027-02-25')
    expect(nextPayDate(25, '2027-01-10', '2027-01-08')).toBe('2027-02-25')
    expect(nextPayDate(31, '2027-01-31', '2027-01-31')).toBe('2027-02-28')
    expect(nextPayDate(5, '2027-12-20')).toBe('2028-01-05')
  })
})

describe('thisPaySummary', () => {
  it('is null with no payment yet', () => {
    expect(thisPaySummary(null, null, 50)).toBeNull()
  })
  it('counts spending and money moved out since the pay day; left is the wallet balance', () => {
    const s = thisPaySummary(pay('a', '2027-01-01', 1500), { income: '1500', spending: '420.10', transfers_in: 0, transfers_out: '100' }, 1179.9)
    expect(s).toEqual({ receivedOn: '2027-01-01', received: 1500, spentSince: 520.1, leftNow: 1179.9 })
  })
})

describe('uniqueWalletName', () => {
  it('keeps the salary name when free, else adds a number', () => {
    expect(uniqueWalletName('Acme pay', ['Cash'])).toBe('Acme pay')
    expect(uniqueWalletName('Acme pay', ['acme PAY', 'Acme pay 2'])).toBe('Acme pay 3')
    expect(uniqueWalletName('   ', [])).toBe('Salary')
  })
})

describe('matchingSalaryWallet', () => {
  const w = (id: string, name: string, currency = 'USD', archived_at: string | null = null) => ({ id, name, currency, archived_at })
  const wallets = [w('1', 'fixed'), w('2', 'Fixed', 'LBP'), w('3', 'Old', 'USD', '2026-01-01')]

  it('finds an active wallet with the same name (any case) and currency', () => {
    expect(matchingSalaryWallet('  FIXED ', 'USD', wallets)?.id).toBe('1')
    expect(matchingSalaryWallet('fixed', 'LBP', wallets)?.id).toBe('2')
  })

  it('ignores archived wallets, other names and an empty name', () => {
    expect(matchingSalaryWallet('Old', 'USD', wallets)).toBeNull()
    expect(matchingSalaryWallet('Other', 'USD', wallets)).toBeNull()
    expect(matchingSalaryWallet('  ', 'USD', wallets)).toBeNull()
  })
})

describe('isDisposableSalaryWallet', () => {
  const empty = { kind: 'salary', opening_balance: '0.00', transactions: 0, otherSalaries: 0, goals: 0, rules: 0 }

  it('deletes an empty, unused salary wallet', () => {
    expect(isDisposableSalaryWallet(empty)).toBe(true)
  })

  it('keeps it when anything would be lost or still uses it', () => {
    expect(isDisposableSalaryWallet({ ...empty, transactions: 1 })).toBe(false)
    expect(isDisposableSalaryWallet({ ...empty, opening_balance: 50 })).toBe(false)
    expect(isDisposableSalaryWallet({ ...empty, otherSalaries: 1 })).toBe(false)
    expect(isDisposableSalaryWallet({ ...empty, goals: 1 })).toBe(false)
    expect(isDisposableSalaryWallet({ ...empty, rules: 1 })).toBe(false)
    expect(isDisposableSalaryWallet({ ...empty, kind: 'cash' })).toBe(false)
  })
})

describe('salaryDeletedMessage', () => {
  it('says what happened to the wallet', () => {
    expect(salaryDeletedMessage({ wallet: null })).toBe('Salary deleted')
    expect(salaryDeletedMessage({ wallet: { name: 'fixed', deleted: true } })).toBe('Salary deleted, and its empty wallet "fixed"')
    expect(salaryDeletedMessage({ wallet: { name: 'fixed', deleted: false } })).toContain('Its wallet "fixed" keeps its money and history')
  })
})
