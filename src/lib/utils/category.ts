import type { Category, CategoryKind } from '@/lib/actions/categoryConstants'

type Labelled = {
  category?: string | null
  user_category?: string | null
  category_id?: string | null
}

/**
 * Display label for a transaction. Prefers the category row (by id) when a lookup
 * is available, then the legacy columns (kept in sync by a DB trigger).
 */
export function categoryLabel(t: Labelled, namesById?: ReadonlyMap<string, string>): string {
  const fromId = t.category_id ? namesById?.get(t.category_id) : undefined
  if (fromId) return fromId
  const custom = t.user_category?.trim()
  if (t.category === 'Other' && custom) return custom
  return t.category || 'Other'
}

export function kindForType(type: 'Spending' | 'Saving' | 'Income'): Extract<CategoryKind, 'expense' | 'saving' | 'income'> {
  if (type === 'Income') return 'income'
  return type === 'Spending' ? 'expense' : 'saving'
}

/** System defaults first, then the user's own; alphabetical, with "Other" last in each group. */
export function sortCategories<T extends Pick<Category, 'user_id' | 'name'>>(list: readonly T[]): T[] {
  const rank = (c: T) => (c.user_id === null ? 0 : 1)
  return [...list].sort((a, b) =>
    rank(a) - rank(b) ||
    Number(a.name === 'Other') - Number(b.name === 'Other') ||
    a.name.localeCompare(b.name)
  )
}

export function categoryNameMap(list: readonly Pick<Category, 'id' | 'name'>[]): Map<string, string> {
  return new Map(list.map((c) => [c.id, c.name]))
}
