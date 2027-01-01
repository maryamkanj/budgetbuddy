export type SubscriptionTier = 'Free' | 'Pro' | 'Business';

/** Limit value that means "no limit". Shown as "Unlimited", never as a number. */
export const UNLIMITED = 999999;

export function isUnlimited(limit: number): boolean {
  return limit >= UNLIMITED;
}

export interface SubscriptionLimits {
  transactions: number;
  goals: number;
  salaries: number;
  /** Wallets in use that the user created (archived and system-made ones do not count) */
  wallets: number;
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
      salaries: 2,
      wallets: 3
    },
    features: [
      '200 transactions per month',
      '10 active goals',
      '2 salary profiles',
      '3 wallets',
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
      transactions: UNLIMITED,
      goals: UNLIMITED,
      salaries: 5,
      wallets: UNLIMITED
    },
    features: [
      'Unlimited transactions',
      'Unlimited goals',
      '5 salary profiles',
      'Unlimited wallets',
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
      transactions: UNLIMITED,
      goals: UNLIMITED,
      salaries: UNLIMITED,
      wallets: UNLIMITED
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
