import { z } from 'zod'
import { isoDateSchema, uuidSchema } from './common'

export const yearSchema = z
  .string({ message: 'Invalid year' })
  .regex(/^\d{4}$/, 'Invalid year')
  .refine((y) => Number(y) >= 2000 && Number(y) <= 2100, 'Year is out of range')

/** Args for the get_transaction_aggregates RPC (mirrors the checks in SQL). */
export const aggregateRangeSchema = z
  .object({
    from: isoDateSchema,
    to: isoDateSchema,
    bucket: z.enum(['week', 'month'], { message: 'Invalid bucket' }),
  })
  .strict()
  .refine((r) => r.from <= r.to, 'Invalid date range')
  .refine(
    (r) => (Date.parse(`${r.to}T00:00:00Z`) - Date.parse(`${r.from}T00:00:00Z`)) / 86_400_000 <= 400,
    'Date range too large'
  )

/** Keyset cursor for the transactions list: last row's (date, id). */
export const transactionCursorSchema = z
  .object({ date: isoDateSchema, id: uuidSchema })
  .strict()
  .nullable()
