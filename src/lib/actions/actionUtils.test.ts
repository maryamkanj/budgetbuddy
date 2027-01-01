import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/db/server', () => ({ createServerSupabase: vi.fn() }))
vi.mock('@/lib/db/auth', () => ({ getCurrentUser: vi.fn(), getCurrentProfile: vi.fn() }))

const { mapError } = await import('./actionUtils')

describe('mapError', () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})

  it('shows the fixed message of our own business-rule errors', () => {
    expect(mapError({ code: 'BB400', message: 'This wallet is archived' }, 't')).toBe('This wallet is archived')
  })
  it('hides database details for every other error', () => {
    expect(mapError({ code: '23514', message: 'violates check constraint "transactions_transfer_shape"' }, 't'))
      .toBe('The submitted values are not allowed')
    expect(mapError({ code: 'XX000', message: 'internal detail' }, 't')).toBe('Something went wrong. Please try again.')
  })
})
