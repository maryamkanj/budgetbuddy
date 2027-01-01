import { describe, expect, it } from 'vitest'
import { parsePeriod, periodRange, splitRange } from './periods'

describe('parsePeriod', () => {
  it('accepts known periods and falls back to this month', () => {
    expect(parsePeriod('all')).toBe('all')
    expect(parsePeriod('last-month')).toBe('last-month')
    expect(parsePeriod('forever')).toBe('month')
    expect(parsePeriod(undefined)).toBe('month')
    expect(parsePeriod(['year'])).toBe('month')
  })
})

describe('periodRange', () => {
  it('covers the current month', () => {
    expect(periodRange('month', '2027-01-01')).toEqual({ from: '2027-01-01', to: '2027-01-31', label: 'JANUARY 2027' })
  })
  it('crosses the year for last month in January', () => {
    expect(periodRange('last-month', '2027-01-15')).toEqual({ from: '2026-12-01', to: '2026-12-31', label: 'DECEMBER 2026' })
  })
  it('covers the whole year', () => {
    expect(periodRange('year', '2027-03-09')).toEqual({ from: '2027-01-01', to: '2027-12-31', label: '2027' })
  })
  it('runs from the first transaction to today (or a later future-dated one)', () => {
    expect(periodRange('all', '2027-01-01', { earliest: '2024-05-02', latest: '2026-12-30' }))
      .toEqual({ from: '2024-05-02', to: '2027-01-01', label: 'ALL TIME' })
    expect(periodRange('all', '2027-01-01', { earliest: '2026-01-01', latest: '2027-02-10' })?.to).toBe('2027-02-10')
    expect(periodRange('all', '2027-01-01')).toBeNull()
  })
})

describe('splitRange', () => {
  it('keeps a short range whole', () => {
    expect(splitRange('2027-01-01', '2027-01-31')).toEqual([{ from: '2027-01-01', to: '2027-01-31' }])
  })
  it('splits a long range into back-to-back pieces with no gap or overlap', () => {
    const parts = splitRange('2020-01-01', '2026-12-31')
    expect(parts[0].from).toBe('2020-01-01')
    expect(parts[parts.length - 1].to).toBe('2026-12-31')
    for (let i = 1; i < parts.length; i++) {
      const prevEnd = new Date(`${parts[i - 1].to}T00:00:00Z`).getTime()
      expect(new Date(`${parts[i].from}T00:00:00Z`).getTime() - prevEnd).toBe(86_400_000)
    }
    expect(parts.length).toBe(7)
  })
})
