import { describe, it, expect } from 'vitest'
import { categoryLabel, categoryNameMap, kindForType, sortCategories } from './category'
import { transactionCreateSchema } from '@/lib/validation'

const cat = (id: string, name: string, user_id: string | null = null) => ({ id, name, user_id })

describe('categoryLabel', () => {
  it('prefers the category row name when a lookup is given', () => {
    const names = categoryNameMap([cat('c1', 'Gym')])
    expect(categoryLabel({ category: 'Other', user_category: 'old', category_id: 'c1' }, names)).toBe('Gym')
  })

  it('falls back to legacy columns (enum value, or Other + user_category)', () => {
    expect(categoryLabel({ category: 'Food', user_category: null })).toBe('Food')
    expect(categoryLabel({ category: 'Other', user_category: '  Gym ' })).toBe('Gym')
    expect(categoryLabel({ category: 'Other', user_category: '   ' })).toBe('Other')
    expect(categoryLabel({ category: 'Bills', user_category: 'ignored' })).toBe('Bills')
  })

  it('handles optimistic rows with no legacy columns yet', () => {
    expect(categoryLabel({ category_id: 'missing' }, new Map())).toBe('Other')
  })
})

describe('kindForType', () => {
  it('maps transaction type to category kind', () => {
    expect(kindForType('Spending')).toBe('expense')
    expect(kindForType('Saving')).toBe('saving')
  })
})

describe('sortCategories', () => {
  it('puts system defaults first, alphabetical, Other last in each group', () => {
    const sorted = sortCategories([
      cat('1', 'Zoo', 'u'), cat('2', 'Other'), cat('3', 'Bills'), cat('4', 'Other', 'u'), cat('5', 'Art', 'u'),
    ])
    expect(sorted.map(c => c.id)).toEqual(['3', '2', '5', '1', '4'])
  })
})

describe('transactionCreateSchema category_id', () => {
  const base = { type: 'Spending', currency: 'USD', amount: 10, date: '2026-01-01' }

  it('accepts a uuid category_id', () => {
    expect(transactionCreateSchema.safeParse({ ...base, category_id: '0b7c5a7e-3b9a-4f2e-9a51-2a4d1f0c9e11' }).success).toBe(true)
  })

  it('rejects a missing or non-uuid category_id and the old enum/free-text fields', () => {
    expect(transactionCreateSchema.safeParse(base).success).toBe(false)
    expect(transactionCreateSchema.safeParse({ ...base, category_id: 'Food' }).success).toBe(false)
    expect(transactionCreateSchema.safeParse({
      ...base, category_id: '0b7c5a7e-3b9a-4f2e-9a51-2a4d1f0c9e11', category: 'Food',
    }).success).toBe(false)
    expect(transactionCreateSchema.safeParse({
      ...base, category_id: '0b7c5a7e-3b9a-4f2e-9a51-2a4d1f0c9e11', user_category: 'Gym',
    }).success).toBe(false)
  })
})
