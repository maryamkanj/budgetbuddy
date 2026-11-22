import { z } from 'zod'
import { currencySchema } from './common'

export const profileUpdateSchema = z
  .object({
    name: z.string().trim().min(1).max(100),
    avatar_url: z.string().url().max(2048).nullable(),
    timezone: z.string().min(1).max(64),
    currency: currencySchema,
  })
  .partial()
  .strict()

export const newPasswordSchema = z
  .string({ message: 'Password is required' })
  .min(8, 'Password must be at least 8 characters')
  .max(128, 'Password is too long (max 128)')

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
