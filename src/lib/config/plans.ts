export type SubscriptionTier = 'Free' | 'Pro' | 'Business';

export interface SubscriptionLimits {
  transactions: number;
  goals: number;
  salaries: number;
}

export interface SubscriptionPlan {
  id: SubscriptionTier;
  name: string;
  price: { monthly: number; yearly: number };
  limits: SubscriptionLimits;
  features: string[];
  description: string;
}

export const SUBSCRIPTION_PLANS: Record<SubscriptionTier, SubscriptionPlan> = {
  Free: {
    id: 'Free',
    name: 'Free',
    price: { monthly: 0, yearly: 0 },
    limits: {
      transactions: 200,
      goals: 10,
      salaries: 2
    },
    features: [
      '200 transactions per month',
      '10 active goals',
      '2 salary profiles',
      'Dashboard and reports',
      'CSV and PDF export'
    ],
    description: 'Perfect for getting started'
  },
  Pro: {
    id: 'Pro',
    name: 'Pro',
    price: { monthly: 9.99, yearly: 99.99 },
    limits: {
      transactions: 999999,
      goals: 999999,
      salaries: 5
    },
    features: [
      'Unlimited transactions',
      'Unlimited goals',
      '5 salary profiles',
      'Custom categories',
      'Dashboard and reports',
      'CSV and PDF export'
    ],
    description: 'For serious budget planners'
  },
  Business: {
    id: 'Business',
    name: 'Business',
    price: { monthly: 29.99, yearly: 299.99 },
    limits: {
      transactions: 999999,
      goals: 999999,
      salaries: 999999
    },
    features: [
      'Everything in Pro',
      'Unlimited salary profiles'
    ],
    description: 'For people with many income sources'
  }
};

export const PLAN_LIMITS = Object.entries(SUBSCRIPTION_PLANS).reduce((acc, [key, plan]) => {
  acc[key as SubscriptionTier] = plan.limits;
  return acc;
}, {} as Record<SubscriptionTier, SubscriptionLimits>);

/** Custom categories are a paid feature (Pro and Business). Used by both the UI and the server action. */
export function canUseCustomCategories(tier: SubscriptionTier): boolean {
  return tier !== 'Free';
}
