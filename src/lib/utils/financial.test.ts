import { describe, it, expect } from 'vitest'
import { formatCurrency } from './financial'

describe('formatCurrency', () => {
  it('shows whole dollar amounts without decimals', () => {
    expect(formatCurrency(173, 'USD')).toBe('$173')
    expect(formatCurrency(1_000_000, 'USD')).toBe('$1,000,000')
    expect(formatCurrency(-25, 'USD')).toBe('-$25')
  })

  it('keeps cents so small amounts never show as $0', () => {
    expect(formatCurrency(4.5, 'USD')).toBe('$4.50')
    expect(formatCurrency(0.01, 'USD')).toBe('$0.01')
    expect(formatCurrency(-0.4, 'USD')).toBe('-$0.40')
    expect(formatCurrency(100.33, 'USD')).toBe('$100.33')
  })

  it('treats float noise as whole', () => {
    expect(formatCurrency(0.1 + 0.2 + 0.7, 'USD')).toBe('$1')
  })

  it('shows LBP without decimals', () => {
    expect(formatCurrency(9_000_000, 'LBP')).toMatch(/^LBP\s9,000,000$/)
    expect(formatCurrency(1500.6, 'LBP')).toMatch(/1,501$/)
  })
})
