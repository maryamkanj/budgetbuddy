import { z } from 'zod'
import { amountSchema, currencySchema, isoDateSchema, uuidSchema } from './common'

export const transactionNoteSchema = z.string().trim().max(500, 'Note is too long (max 500)')
export const userCategorySchema = z.string().trim().min(1).max(50, 'Category name is too long (max 50)')

export const transactionCreateSchema = z
  .object({
    type: z.enum(['Spending', 'Saving'], { message: 'Invalid type' }),
    currency: currencySchema,
    amount: amountSchema,
    date: isoDateSchema,
    // Ownership and kind (expense/saving vs type) are enforced by a DB trigger
    category_id: uuidSchema,
    note: transactionNoteSchema.nullable().optional(),
  })
  .strict()

export const transactionUpdateSchema = transactionCreateSchema
  .partial()
  .strict()
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update')
