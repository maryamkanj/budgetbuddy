import { describe, expect, it } from 'vitest'
import { clientIp } from './clientIp'

const h = (values: Record<string, string>) => new Headers(values)

describe('clientIp', () => {
  it('uses x-real-ip, then the first x-forwarded-for entry', () => {
    expect(clientIp(h({ 'x-real-ip': '2.2.2.2', 'x-forwarded-for': '9.9.9.9' }))).toBe('2.2.2.2')
    expect(clientIp(h({ 'x-forwarded-for': '3.3.3.3, 4.4.4.4' }))).toBe('3.3.3.3')
    expect(clientIp(h({}))).toBe('unknown')
  })
  it('ignores headers the host does not set, which a caller could forge', () => {
    expect(clientIp(h({ 'x-nf-client-connection-ip': '1.1.1.1', 'x-real-ip': '2.2.2.2' }))).toBe('2.2.2.2')
  })
})
