import { describe, expect, it } from 'vitest'
import {
  amountSchema,
  goalCreateSchema,
  goalUpdateSchema,
  isoDateSchema,
  newPasswordSchema,
  parseOrError,
  signUpSchema,
  transactionCreateSchema,
  transactionUpdateSchema,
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
