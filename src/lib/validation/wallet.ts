import { z } from 'zod'
import { currencySchema } from './common'

/** Limits match the wallets table in supabase/migrations/006_wallets.sql. */
export const MAX_WALLET_BALANCE = 1e12

export const walletKinds = ['cash', 'salary', 'savings', 'investment'] as const
export const walletKindSchema = z.enum(walletKinds, { message: 'Invalid wallet type' })
export const walletNameSchema = z.string().trim().min(1, 'Name is required').max(50, 'Name is too long (max 50)')

const hasAtMostTwoDecimals = (v: number) => Math.abs(Math.round(v * 100) - v * 100) < 1e-6

/** Starting balance: may be negative (an overdrawn account), 0 by default. */
export const openingBalanceSchema = z
  .number({ message: 'Starting balance must be a number' })
  .finite('Starting balance must be a number')
  .min(-MAX_WALLET_BALANCE, 'Starting balance is too small')
  .max(MAX_WALLET_BALANCE, 'Starting balance is too large')
  .refine(hasAtMostTwoDecimals, 'Starting balance can have at most 2 decimals')

export const walletCreateSchema = z
  .object({
    name: walletNameSchema,
    kind: walletKindSchema,
    currency: currencySchema,
    opening_balance: openingBalanceSchema.optional(),
  })
  .strict()

/** The currency is fixed once a wallet exists (its transactions are in it). */
export const walletUpdateSchema = z
  .object({
    name: walletNameSchema,
    kind: walletKindSchema,
    opening_balance: openingBalanceSchema,
  })
  .partial()
  .strict()
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update')
