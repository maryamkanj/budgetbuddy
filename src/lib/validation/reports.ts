import { z } from 'zod'

export const yearSchema = z
  .string({ message: 'Invalid year' })
  .regex(/^\d{4}$/, 'Invalid year')
  .refine((y) => Number(y) >= 2000 && Number(y) <= 2100, 'Year is out of range')
