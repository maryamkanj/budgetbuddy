import { z } from 'zod'
import { amountSchema, currencySchema } from './common'

export const salaryNameSchema = z.string().trim().min(1, 'Nickname is required').max(100, 'Nickname is too long (max 100)')
export const companyNameSchema = z.string().trim().max(100, 'Company name is too long (max 100)')

export const salaryCreateSchema = z
  .object({
    salary_name: salaryNameSchema,
    company_name: companyNameSchema.nullable().optional(),
    base_salary: amountSchema,
    currency: currencySchema,
  })
  .strict()

export const salaryUpdateSchema = salaryCreateSchema
  .partial()
  .strict()
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update')
