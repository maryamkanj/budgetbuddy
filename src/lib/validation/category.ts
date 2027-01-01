import { z } from 'zod'

export const customCategoryNameSchema = z.string().trim().min(1, 'Category name is required').max(50, 'Category name is too long (max 50)')
export const customCategoryTypeSchema = z.enum(['expense', 'saving', 'allocation', 'income'], { message: 'Invalid category type' })

export const customCategorySchema = z
  .object({
    name: customCategoryNameSchema,
    type: customCategoryTypeSchema,
  })
  .strict()
