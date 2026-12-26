import { describe, it, expect } from 'vitest'
import { SUBSCRIPTION_PLANS, UNLIMITED, isUnlimited, canUseCustomCategories } from './plans'

describe('plan limits', () => {
  it('treats the sentinel as unlimited and real limits as limited', () => {
    expect(isUnlimited(UNLIMITED)).toBe(true)
    expect(isUnlimited(200)).toBe(false)
    expect(isUnlimited(SUBSCRIPTION_PLANS.Pro.limits.transactions)).toBe(true)
    expect(isUnlimited(SUBSCRIPTION_PLANS.Pro.limits.salaries)).toBe(false)
    expect(isUnlimited(SUBSCRIPTION_PLANS.Business.limits.salaries)).toBe(true)
  })

  it('keeps every Free limit finite', () => {
    for (const limit of Object.values(SUBSCRIPTION_PLANS.Free.limits)) expect(isUnlimited(limit)).toBe(false)
  })

  it('allows custom categories only on paid plans', () => {
    expect(canUseCustomCategories('Free')).toBe(false)
    expect(canUseCustomCategories('Pro')).toBe(true)
    expect(canUseCustomCategories('Business')).toBe(true)
  })
})
