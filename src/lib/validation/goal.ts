import { z } from 'zod'
import { amountSchema, currencySchema, isoDateSchema, nonNegativeAmountSchema, uuidSchema } from './common'

export const goalTitleSchema = z.string().trim().min(1, 'Title is required').max(100, 'Title is too long (max 100)')

export const goalCreateSchema = z
  .object({
    title: goalTitleSchema,
    target_amount: amountSchema,
    target_currency: currencySchema,
    current_amount: nonNegativeAmountSchema,
    deadline: isoDateSchema,
    // Linked wallet: the database then keeps current_amount equal to its balance
    // (owner, currency and archived checks live in 007_goal_wallets.sql)
    wallet_id: uuidSchema.nullable().optional(),
    // Only an explicit fail / un-fail is accepted: Completed is derived from the
    // amounts and Overdue from the deadline (see src/lib/utils/goals.ts).
    status: z.enum(['Active', 'Failed'], { message: 'Invalid status' }).optional(),
  })
  .strict()

export const goalUpdateSchema = goalCreateSchema
  .partial()
  .strict()
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update')
