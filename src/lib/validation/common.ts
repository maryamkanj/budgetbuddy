import { z } from 'zod'

export const MAX_AMOUNT = 1e9

export const uuidSchema = z.guid({ message: 'Invalid id' })
export const currencySchema = z.enum(['USD', 'LBP'], { message: 'Invalid currency' })

const hasAtMostTwoDecimals = (v: number) => Math.abs(Math.round(v * 100) - v * 100) < 1e-6

export const amountSchema = z
  .number({ message: 'Amount must be a number' })
  .finite('Amount must be a number')
  .positive('Amount must be greater than 0')
  .max(MAX_AMOUNT, 'Amount is too large')
  .refine(hasAtMostTwoDecimals, 'Amount can have at most 2 decimals')

export const nonNegativeAmountSchema = z
  .number({ message: 'Amount must be a number' })
  .finite('Amount must be a number')
  .min(0, 'Amount cannot be negative')
  .max(MAX_AMOUNT, 'Amount is too large')
  .refine(hasAtMostTwoDecimals, 'Amount can have at most 2 decimals')

/** For values computed by the client (e.g. base x percentage): rounds to 2 decimals instead of rejecting. */
export const computedAmountSchema = z
  .number({ message: 'Amount must be a number' })
  .finite('Amount must be a number')
  .min(0, 'Amount cannot be negative')
  .max(MAX_AMOUNT, 'Amount is too large')
  .transform((v) => Math.round(v * 100) / 100)

/** For form inputs that hold numbers as strings: same rules as the server. */
export const amountStringSchema = (opts: { allowZero?: boolean; message: string }) =>
  z.string().refine((val) => {
    if (val.trim() === '') return false
    const n = Number(val)
    return (opts.allowZero ? nonNegativeAmountSchema : amountSchema).safeParse(n).success
  }, opts.message)

export const isoDateSchema = z
  .string({ message: 'Date is required' })
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid date')
  .refine((s) => {
    const d = new Date(`${s}T00:00:00Z`)
    return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(s)
  }, 'Invalid date')
  .refine((s) => s >= '1900-01-01' && s <= '2200-12-31', 'Date is out of range')

/** Parses input and returns the ActionResult shape used by all server actions. */
export function parseOrError<S extends z.ZodType>(
  schema: S,
  input: unknown
): { success: true; data: z.output<S> } | { success: false; error: string } {
  const result = schema.safeParse(input)
  if (result.success) return { success: true, data: result.data }
  return { success: false, error: result.error.issues[0]?.message ?? 'Invalid input' }
}
