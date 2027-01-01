import { z } from 'zod'
import { amountSchema, currencySchema, isoDateSchema, uuidSchema } from './common'
import { MAX_WALLET_BALANCE } from './wallet'

export const transactionNoteSchema = z.string().trim().max(500, 'Note is too long (max 500)')
export const userCategorySchema = z.string().trim().min(1).max(50, 'Category name is too long (max 50)')
export const transactionTypeSchema = z.enum(['Spending', 'Saving', 'Income'], { message: 'Invalid type' })

/** Amount received in the other wallet's currency (USD -> LBP can exceed the 1e9 amount cap). */
export const toAmountSchema = z
  .number({ message: 'Amount received must be a number' })
  .finite('Amount received must be a number')
  .positive('Amount received must be greater than 0')
  .max(MAX_WALLET_BALANCE, 'Amount received is too large')
  .refine((v) => Math.abs(Math.round(v * 100) - v * 100) < 1e-6, 'Amount received can have at most 2 decimals')

const transactionFields = z
  .object({
    type: transactionTypeSchema,
    currency: currencySchema,
    amount: amountSchema,
    date: isoDateSchema,
    // Ownership and kind (expense/saving/income vs type) are enforced by a DB trigger
    category_id: uuidSchema,
    note: transactionNoteSchema.nullable().optional(),
    // Wallet rules (owner, currency, archived, transfer target) are enforced by a DB trigger.
    // Omitting wallet_id (and to_wallet_id) lets the DB pick the default wallet for the currency.
    wallet_id: uuidSchema.optional(),
    to_wallet_id: uuidSchema.nullable().optional(),
    to_amount: toAmountSchema.nullable().optional(),
    salary_id: uuidSchema.nullable().optional(),
  })
  .strict()

type TransactionFields = z.infer<typeof transactionFields>

/** Cross-field rules that can be checked without the DB. */
function checkShape(v: Partial<TransactionFields>, ctx: z.RefinementCtx) {
  const hasTarget = v.to_wallet_id != null || v.to_amount != null
  if (v.type !== undefined && v.type !== 'Saving' && hasTarget) {
    ctx.addIssue({ code: 'custom', message: 'Only a saving moves money to another wallet', path: ['to_wallet_id'] })
  }
  if (v.to_wallet_id != null && v.to_wallet_id === v.wallet_id) {
    ctx.addIssue({ code: 'custom', message: 'Choose two different wallets', path: ['to_wallet_id'] })
  }
  if (v.salary_id != null && v.type !== undefined && v.type !== 'Income') {
    ctx.addIssue({ code: 'custom', message: 'Only income can be linked to a salary', path: ['salary_id'] })
  }
}

export const transactionCreateSchema = transactionFields.superRefine((v, ctx) => {
  checkShape(v, ctx)
  // A client that picks the wallet must also pick where a saving goes
  if (v.type === 'Saving' && v.wallet_id !== undefined && v.to_wallet_id == null) {
    ctx.addIssue({ code: 'custom', message: 'Choose the wallet the money goes to', path: ['to_wallet_id'] })
  }
})

export const transactionUpdateSchema = transactionFields
  .partial()
  .strict()
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update')
  .superRefine(checkShape)
