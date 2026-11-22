import { z } from 'zod'
import { amountSchema, currencySchema, isoDateSchema, nonNegativeAmountSchema } from './common'

export const goalTitleSchema = z.string().trim().min(1, 'Title is required').max(100, 'Title is too long (max 100)')

export const goalCreateSchema = z
  .object({
    title: goalTitleSchema,
    target_amount: amountSchema,
    target_currency: currencySchema,
    current_amount: nonNegativeAmountSchema,
    deadline: isoDateSchema,
    status: z.enum(['Active', 'Completed', 'Failed', 'Overdue'], { message: 'Invalid status' }).optional(),
  })
  .strict()

export const goalUpdateSchema = goalCreateSchema
  .partial()
  .strict()
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update')
