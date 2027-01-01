import { z } from 'zod'
import { currencySchema } from './common'
import { isValidTimeZone } from '@/lib/utils/date'
import { MAX_USER_RATE, MIN_USER_RATE } from '@/lib/utils/exchangeRate'

/** A user's own LBP-per-USD rate: 1,000 to 1,000,000, at most 2 decimals. */
export const userExchangeRateSchema = z
  .number({ message: 'Enter a rate' })
  .finite('Enter a rate')
  .min(MIN_USER_RATE, `The rate must be at least ${MIN_USER_RATE.toLocaleString('en-US')} LBP`)
  .max(MAX_USER_RATE, `The rate must be at most ${MAX_USER_RATE.toLocaleString('en-US')} LBP`)
  .refine((v) => Math.abs(Math.round(v * 100) - v * 100) < 1e-6, 'Use at most 2 decimals')

export const profileUpdateSchema = z
  .object({
    name: z.string().trim().min(1).max(100),
    avatar_url: z.string().url().max(2048).nullable(),
    timezone: z.string().min(1).max(64).refine(isValidTimeZone, 'Invalid timezone'),
    currency: currencySchema,
    /** null: back to the global rate */
    exchange_rate: userExchangeRateSchema.nullable(),
  })
  .partial()
  .strict()

export const PASSWORD_MIN_LENGTH = 8

export const checkPasswordRequirements = (password: string) => ({
  minLength: password.length >= PASSWORD_MIN_LENGTH,
  hasUppercase: /[A-Z]/.test(password),
  hasLowercase: /[a-z]/.test(password),
  hasNumber: /[0-9]/.test(password),
  hasSpecialChar: /[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(password),
})

export const newPasswordSchema = z
  .string({ message: 'Password is required' })
  .min(PASSWORD_MIN_LENGTH, `Password must be at least ${PASSWORD_MIN_LENGTH} characters`)
  .max(128, 'Password is too long (max 128)')
  .refine((pw) => Object.values(checkPasswordRequirements(pw)).every(Boolean), {
    message: 'Password must include upper and lower case letters, a number and a special character',
  })

export const signUpSchema = z
  .object({
    email: z.string().trim().toLowerCase().email('Invalid email address').max(254),
    password: newPasswordSchema,
    name: z.string().trim().min(1, 'Name is required').max(100),
  })
  .strict()

export const signInSchema = z
  .object({
    email: z.string().trim().toLowerCase().email().max(254),
    password: z.string().min(1).max(128),
  })
  .strict()

export const passwordChangeSchema = z
  .object({
    oldPassword: z.string().min(1, 'Current password is required').max(128),
    newPassword: newPasswordSchema,
  })
  .strict()

export const deleteAccountSchema = z
  .object({
    password: z.string().min(1, 'Password is required').max(128),
  })
  .strict()
