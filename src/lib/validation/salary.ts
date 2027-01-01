import { z } from 'zod'
import { amountSchema, currencySchema, isoDateSchema, uuidSchema } from './common'
import { transactionNoteSchema } from './transaction'

export const salaryNameSchema = z.string().trim().min(1, 'Nickname is required').max(100, 'Nickname is too long (max 100)')
export const companyNameSchema = z.string().trim().max(100, 'Company name is too long (max 100)')
export const payDaySchema = z
  .number({ message: 'Pay day must be a number' })
  .int('Pay day must be a whole number')
  .min(1, 'Pay day is between 1 and 31')
  .max(31, 'Pay day is between 1 and 31')

/** A salary payment: the date it arrived and the real amount (may differ from the usual amount). */
export const salaryPaymentSchema = z
  .object({
    date: isoDateSchema,
    amount: amountSchema,
    note: transactionNoteSchema.nullable().optional(),
  })
  .strict()

const salaryFields = z
  .object({
    salary_name: salaryNameSchema,
    company_name: companyNameSchema.nullable().optional(),
    base_salary: amountSchema,
    currency: currencySchema,
    pay_day: payDaySchema.nullable().optional(),
  })
  .strict()

export const salaryCreateSchema = salaryFields
  .extend({
    /** Wallet it is paid into; omitted = a new salary wallet named after the salary */
    wallet_id: uuidSchema.optional(),
    /** "I already received it": records the first payment */
    first_payment: salaryPaymentSchema.optional(),
  })
  .strict()

export const salaryUpdateSchema = salaryFields
  .extend({ wallet_id: uuidSchema })
  .partial()
  .strict()
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update')

export type SalaryCreateInput = z.input<typeof salaryCreateSchema>
export type SalaryUpdateInput = z.input<typeof salaryUpdateSchema>
export type SalaryPaymentInput = z.input<typeof salaryPaymentSchema>
