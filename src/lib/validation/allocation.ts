import { z } from 'zod'
import { uuidSchema } from './common'

export const allocationCategorySchema = z.string().trim().min(1, 'Category is required').max(50, 'Category name is too long (max 50)')
export const percentageSchema = z
  .number({ message: 'Percentage must be a number' })
  .finite('Percentage must be a number')
  .gt(0, 'Percentage must be greater than 0')
  .max(100, 'Percentage cannot exceed 100')

export const allocationCreateSchema = z
  .object({
    salary_id: uuidSchema,
    category: allocationCategorySchema,
    /** The spending category this budget counts; null/absent: a plan line (the DB looks the name up) */
    category_id: uuidSchema.nullable().optional(),
    percentage: percentageSchema,
  })
  .strict()

// allocated_amount is not accepted: the server derives it from base_salary x percentage.
// salary_id is intentionally not updatable: an allocation cannot be moved to another salary
export const allocationUpdateSchema = z
  .object({
    category: allocationCategorySchema,
    category_id: uuidSchema.nullable(),
    percentage: percentageSchema,
  })
  .partial()
  .strict()
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update')

export type AllocationCreateInput = z.input<typeof allocationCreateSchema>
export type AllocationUpdateInput = z.input<typeof allocationUpdateSchema>
