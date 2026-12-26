import { describe, it, expect, vi, afterEach } from 'vitest'
import { errorMessage, NETWORK_ERROR_MESSAGE } from './errorMessage'

afterEach(() => vi.unstubAllGlobals())

describe('errorMessage', () => {
  it('keeps the message of an ordinary error', () => {
    expect(errorMessage(new Error('Salary not found'), 'x')).toBe('Salary not found')
  })

  it('uses the fallback for non-errors and empty messages', () => {
    expect(errorMessage('boom', 'Failed to save')).toBe('Failed to save')
    expect(errorMessage(new Error(''), 'Failed to save')).toBe('Failed to save')
  })

  it.each(['Failed to fetch', 'NetworkError when attempting to fetch resource.', 'Load failed'])(
    'turns the browser network error %j into a plain message', (text) => {
      expect(errorMessage(new TypeError(text), 'x')).toBe(NETWORK_ERROR_MESSAGE)
    })

  it('reports offline whatever the error says', () => {
    vi.stubGlobal('navigator', { onLine: false })
    expect(errorMessage(new Error('anything'), 'x')).toBe(NETWORK_ERROR_MESSAGE)
  })
})
