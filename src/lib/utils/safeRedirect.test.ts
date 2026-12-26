import { describe, it, expect } from 'vitest'
import { safeRedirect } from './safeRedirect'

describe('safeRedirect', () => {
  it('keeps same-site paths with their query', () => {
    expect(safeRedirect('/settings?tab=data')).toBe('/settings?tab=data')
    expect(safeRedirect('/salaries/abc')).toBe('/salaries/abc')
  })

  it.each([
    'https://evil.example',
    '//evil.example',
    '/\\evil.example',
    '\\\\evil.example',
    'javascript:alert(1)',
    '/ok\nLocation: //evil.example',
    '/login',
    '/register?x=1',
    '',
    null,
    undefined,
  ])('falls back for %j', (input) => {
    expect(safeRedirect(input as string | null | undefined)).toBe('/dashboard')
  })
})
