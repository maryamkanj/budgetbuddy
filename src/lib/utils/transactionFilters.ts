/**
 * Transaction list filters, kept in the URL
 * (?from=&to=&type=&category=&wallet=&q=) so they survive refresh and Back.
 * Parsing never throws: a bad value is dropped, the rest still apply. Used on
 * both sides: the page reads them from searchParams, the server action
 * re-validates whatever the client sends.
 */
import { isoDateSchema, uuidSchema } from '@/lib/validation/common'

export type TransactionType = 'Spending' | 'Saving' | 'Income'

export interface TransactionFilters {
  /** First day included (YYYY-MM-DD) */
  from?: string
  /** Last day included (YYYY-MM-DD) */
  to?: string
  type?: TransactionType
  /** Category id */
  category?: string
  /** Wallet id: money leaving or entering it */
  wallet?: string
  /** Case-insensitive text the note contains */
  q?: string
}

export const FILTER_KEYS = ['from', 'to', 'type', 'category', 'wallet', 'q'] as const

export const MAX_SEARCH_LENGTH = 100

/** What users see for each stored type: a Saving row is a transfer between wallets. */
export const TYPE_LABEL: Record<TransactionType, string> = { Spending: 'Spending', Income: 'Income', Saving: 'Transfer' }

/** URL value -> stored type ('saving' still works for old links) */
const TYPE_BY_PARAM: Record<string, TransactionType> = { spending: 'Spending', transfer: 'Saving', saving: 'Saving', income: 'Income' }
/** Stored type -> URL value */
const PARAM_BY_TYPE: Record<TransactionType, string> = { Spending: 'spending', Saving: 'transfer', Income: 'income' }

type ParamSource = URLSearchParams | Record<string, unknown> | null | undefined

function read(source: ParamSource, key: string): string | undefined {
  if (!source) return undefined
  const raw = source instanceof URLSearchParams ? source.get(key) : source[key]
  const value = Array.isArray(raw) ? raw[0] : raw
  return typeof value === 'string' ? value.trim() : undefined
}

/** Reads the filters from URL search params (or a plain object); invalid values are dropped. */
export function parseTransactionFilters(source: ParamSource): TransactionFilters {
  const filters: TransactionFilters = {}

  const from = read(source, 'from')
  if (from && isoDateSchema.safeParse(from).success) filters.from = from
  const to = read(source, 'to')
  if (to && isoDateSchema.safeParse(to).success) filters.to = to
  // A reversed range is read as the user meant it
  if (filters.from && filters.to && filters.from > filters.to) [filters.from, filters.to] = [filters.to, filters.from]

  const type = read(source, 'type')?.toLowerCase()
  if (type && TYPE_BY_PARAM[type]) filters.type = TYPE_BY_PARAM[type]

  const category = read(source, 'category')
  if (category && uuidSchema.safeParse(category).success) filters.category = category.toLowerCase()
  const wallet = read(source, 'wallet')
  if (wallet && uuidSchema.safeParse(wallet).success) filters.wallet = wallet.toLowerCase()

  const q = read(source, 'q')?.replace(/\s+/g, ' ').slice(0, MAX_SEARCH_LENGTH).trim()
  if (q) filters.q = q

  return filters
}

export function hasFilters(filters: TransactionFilters): boolean {
  return FILTER_KEYS.some(k => filters[k] !== undefined)
}

/**
 * The query string for these filters, keeping every other param of `base`
 * (e.g. period). Empty string when nothing is left.
 */
export function filtersToQuery(filters: TransactionFilters, base?: URLSearchParams | string): string {
  const params = new URLSearchParams(base)
  for (const key of FILTER_KEYS) params.delete(key)
  if (filters.from) params.set('from', filters.from)
  if (filters.to) params.set('to', filters.to)
  if (filters.type) params.set('type', PARAM_BY_TYPE[filters.type])
  if (filters.category) params.set('category', filters.category)
  if (filters.wallet) params.set('wallet', filters.wallet)
  if (filters.q) params.set('q', filters.q)
  const query = params.toString()
  return query ? `?${query}` : ''
}

/** Escapes LIKE wildcards so the search matches them literally. */
export function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, '\\$&')
}

type FilterableTransaction = {
  date: string
  type: string
  category_id: string
  wallet_id: string
  to_wallet_id: string | null
  note: string | null
}

/** Same rules as the server query (for rows added or edited while a filter is on). */
export function matchesFilters(t: FilterableTransaction, filters: TransactionFilters): boolean {
  if (filters.from && t.date < filters.from) return false
  if (filters.to && t.date > filters.to) return false
  if (filters.type && t.type !== filters.type) return false
  if (filters.category && t.category_id !== filters.category) return false
  if (filters.wallet && t.wallet_id !== filters.wallet && t.to_wallet_id !== filters.wallet) return false
  if (filters.q && !(t.note ?? '').toLowerCase().includes(filters.q.toLowerCase())) return false
  return true
}
