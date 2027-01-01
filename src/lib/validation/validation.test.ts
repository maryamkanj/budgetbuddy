import { describe, expect, it } from 'vitest'
import {
  amountSchema,
  goalCreateSchema,
  goalUpdateSchema,
  isoDateSchema,
  newPasswordSchema,
  parseOrError,
  profileUpdateSchema,
  signUpSchema,
  transactionCreateSchema,
  transactionUpdateSchema,
  walletCreateSchema,
  walletUpdateSchema,
} from './index'

const UUID = '3f2b8c1e-5a4d-4e6f-9a1b-2c3d4e5f6a7b'

describe('amountSchema', () => {
  it('accepts normal amounts', () => {
    expect(amountSchema.safeParse(12.34).success).toBe(true)
  })
  it.each([0, -5, NaN, Infinity, 1.005, 2e9])('rejects %s', (v) => {
    expect(amountSchema.safeParse(v).success).toBe(false)
  })
})

describe('isoDateSchema', () => {
  it('accepts a real date', () => {
    expect(isoDateSchema.safeParse('2026-02-28').success).toBe(true)
  })
  it.each(['2026-02-30', '2026-13-01', '28/02/2026', '1800-01-01'])('rejects %s', (v) => {
    expect(isoDateSchema.safeParse(v).success).toBe(false)
  })
})

describe('transactionCreateSchema', () => {
  const valid = { type: 'Spending', currency: 'USD', amount: 5, date: '2026-01-15', category_id: UUID }

  it('accepts a valid transaction', () => {
    expect(transactionCreateSchema.safeParse(valid).success).toBe(true)
  })
  it('rejects unknown fields (strict)', () => {
    expect(transactionCreateSchema.safeParse({ ...valid, user_id: UUID }).success).toBe(false)
  })
  it('rejects an invalid currency', () => {
    expect(transactionCreateSchema.safeParse({ ...valid, currency: 'EUR' }).success).toBe(false)
  })
  it('rejects an over-long note', () => {
    expect(transactionCreateSchema.safeParse({ ...valid, note: 'x'.repeat(501) }).success).toBe(false)
  })
  it('update must change something', () => {
    expect(transactionUpdateSchema.safeParse({}).success).toBe(false)
    expect(transactionUpdateSchema.safeParse({ amount: 9 }).success).toBe(true)
  })
})

describe('goal schemas', () => {
  const valid = {
    title: 'Laptop',
    target_amount: 1000,
    target_currency: 'USD',
    current_amount: 0,
    deadline: '2027-01-01',
  }

  it('accepts a valid goal', () => {
    expect(goalCreateSchema.safeParse(valid).success).toBe(true)
  })
  it('cannot set status to Completed directly', () => {
    expect(goalCreateSchema.safeParse({ ...valid, status: 'Completed' }).success).toBe(false)
  })
  it('rejects an empty update', () => {
    expect(goalUpdateSchema.safeParse({}).success).toBe(false)
  })
  it('links to a wallet by id, or unlinks with null', () => {
    const id = '7b3c1f4e-2a1d-4c8e-9f6a-0b2d4e6f8a1c'
    expect(goalCreateSchema.safeParse({ ...valid, wallet_id: id }).success).toBe(true)
    expect(goalUpdateSchema.safeParse({ wallet_id: null }).success).toBe(true)
    expect(goalUpdateSchema.safeParse({ wallet_id: 'savings' }).success).toBe(false)
  })
})

describe('auth schemas', () => {
  it('password needs upper, lower, number and special character', () => {
    expect(newPasswordSchema.safeParse('Passw0rd!').success).toBe(true)
    expect(newPasswordSchema.safeParse('password1!').success).toBe(false)
    expect(newPasswordSchema.safeParse('Short1!').success).toBe(false)
  })
  it('sign-up normalises the email', () => {
    const r = signUpSchema.safeParse({ email: '  A@B.Com ', password: 'Passw0rd!', name: 'Sam' })
    expect(r.success && r.data.email).toBe('a@b.com')
  })
})

describe('parseOrError', () => {
  it('returns the first issue message', () => {
    expect(parseOrError(amountSchema, -1)).toEqual({ success: false, error: 'Amount must be greater than 0' })
  })
})

describe('wallet schemas', () => {
  it('accepts a wallet and trims its name', () => {
    const r = walletCreateSchema.safeParse({ name: '  Savings ', kind: 'savings', currency: 'USD', opening_balance: -20.5 })
    expect(r.success && r.data.name).toBe('Savings')
  })
  it.each([
    { name: '', kind: 'cash', currency: 'USD' },
    { name: 'x'.repeat(51), kind: 'cash', currency: 'USD' },
    { name: 'A', kind: 'crypto', currency: 'USD' },
    { name: 'A', kind: 'cash', currency: 'EUR' },
    { name: 'A', kind: 'cash', currency: 'USD', opening_balance: 1.001 },
    { name: 'A', kind: 'cash', currency: 'USD', user_id: UUID },
  ])('rejects %o', (v) => {
    expect(walletCreateSchema.safeParse(v).success).toBe(false)
  })
  it('does not let the currency change on update', () => {
    expect(walletUpdateSchema.safeParse({ currency: 'LBP' }).success).toBe(false)
    expect(walletUpdateSchema.safeParse({}).success).toBe(false)
    expect(walletUpdateSchema.safeParse({ opening_balance: 0 }).success).toBe(true)
  })
})

describe('transaction wallet fields', () => {
  const OTHER = '9e8d7c6b-5a4f-4e3d-8c2b-1a0f9e8d7c6b'
  const base = { currency: 'USD', amount: 5, date: '2026-01-15', category_id: UUID }

  it('still accepts a transaction without a wallet (the DB picks the default)', () => {
    expect(transactionCreateSchema.safeParse({ ...base, type: 'Saving' }).success).toBe(true)
  })
  it('accepts income linked to a salary and a transfer between two wallets', () => {
    expect(transactionCreateSchema.safeParse({ ...base, type: 'Income', wallet_id: UUID, salary_id: OTHER }).success).toBe(true)
    expect(transactionCreateSchema.safeParse({ ...base, type: 'Saving', wallet_id: UUID, to_wallet_id: OTHER, to_amount: 447_500 }).success).toBe(true)
  })
  it.each([
    ['a saving that picks a wallet but no target', { type: 'Saving', wallet_id: UUID }],
    ['a transfer to the same wallet', { type: 'Saving', wallet_id: UUID, to_wallet_id: UUID }],
    ['spending with a target wallet', { type: 'Spending', wallet_id: UUID, to_wallet_id: OTHER }],
    ['spending linked to a salary', { type: 'Spending', salary_id: OTHER }],
    ['a bad wallet id', { type: 'Spending', wallet_id: 'nope' }],
    ['a negative received amount', { type: 'Saving', wallet_id: UUID, to_wallet_id: OTHER, to_amount: -1 }],
  ])('rejects %s', (_label, extra) => {
    expect(transactionCreateSchema.safeParse({ ...base, ...extra }).success).toBe(false)
  })
  it('checks the same shape rules on update', () => {
    expect(transactionUpdateSchema.safeParse({ type: 'Spending', to_wallet_id: OTHER }).success).toBe(false)
    expect(transactionUpdateSchema.safeParse({ wallet_id: UUID }).success).toBe(true)
  })
})

describe('profileUpdateSchema timezone', () => {
  it('accepts real IANA zones only', () => {
    expect(profileUpdateSchema.safeParse({ timezone: 'Asia/Beirut' }).success).toBe(true)
    expect(profileUpdateSchema.safeParse({ timezone: 'Mars/Olympus' }).success).toBe(false)
  })
})
