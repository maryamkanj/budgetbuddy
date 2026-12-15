'use client';

import { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { TierBadge } from '@/components/features/saas/BadgeTier';
import { UsageMeter } from '@/components/features/saas/UsageMeter';
import {
  Crown, Star, Check, TrendingUp, CreditCard, Shield
} from 'lucide-react';
import { useSubscription, useUsageLimits } from '@/providers/SubscriptionProvider';
import { SUBSCRIPTION_PLANS, SubscriptionTier } from '@/lib/config/plans';
import { useSupabaseAuth } from '@/providers/SupabaseAuthProvider';

interface Plan {
  id: SubscriptionTier;
  name: string;
  price: string;
  description: string;
  features: string[];
  highlighted?: boolean;
  icon: React.ReactNode;
}

export function SubscriptionClient() {
  const { userProfile, loading: authLoading } = useSupabaseAuth();
  const { tier: currentTier } = useSubscription();
  const usageLimits = useUsageLimits();
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'yearly'>('monthly');

  const plans: Plan[] = [
    {
      ...SUBSCRIPTION_PLANS.Free,
      price: '$0',
      icon: <Star className="h-6 w-6" />
    },
    {
      ...SUBSCRIPTION_PLANS.Pro,
      price: billingCycle === 'monthly' ? `$${SUBSCRIPTION_PLANS.Pro.price.monthly}` : `$${(SUBSCRIPTION_PLANS.Pro.price.yearly / 12).toFixed(2)}`,
      highlighted: true,
      icon: <Crown className="h-6 w-6" />
    },
    {
      ...SUBSCRIPTION_PLANS.Business,
      price: billingCycle === 'monthly' ? `$${SUBSCRIPTION_PLANS.Business.price.monthly}` : `$${(SUBSCRIPTION_PLANS.Business.price.yearly / 12).toFixed(2)}`,
      icon: <Shield className="h-6 w-6" />
    }
  ];

  if (authLoading) return null;
  if (!userProfile) return null;

  return (
    <div className="space-y-8">
      <p className="text-center text-sm text-muted-foreground">Demo plans: no real payments. Plan changes are not available.</p>
      <Card className="border-border shadow-sm max-w-2xl mx-auto">
        <CardHeader>
          <CardTitle className="flex items-center justify-between">
            <span>Current Plan</span>
            <TierBadge tier={currentTier} />
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-semibold text-lg text-foreground">{currentTier} Plan</h3>
              <p className="text-muted-foreground">
                {currentTier === 'Free' ? 'No subscription active' : 'Monthly billing'}
              </p>
            </div>
            <div className="text-right">
              <p className="text-2xl font-bold text-foreground">
                ${SUBSCRIPTION_PLANS[currentTier].price.monthly}
              </p>
              {currentTier !== 'Free' && <p className="text-sm text-muted-foreground">per month</p>}
            </div>
          </div>

          {currentTier !== 'Free' && (
            <div className="pt-4 border-t border-border">
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">Billing Status</span>
                <Badge variant="income">Active</Badge>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 max-w-4xl mx-auto pt-8">
        <UsageMeter
          title="Monthly Transactions"
          current={usageLimits.transactions.current}
          limit={usageLimits.transactions.limit}
          unit="transactions"
          icon={<TrendingUp className="h-4 w-4 text-primary-text" />}
          showUpgradeButton={currentTier === 'Free' && usageLimits.transactions.isNearLimit}
        />
        <UsageMeter
          title="Active Goals"
          current={usageLimits.goals.current}
          limit={usageLimits.goals.limit}
          unit="goals"
          icon={<Star className="h-4 w-4 text-primary-text" />}
          showUpgradeButton={currentTier === 'Free' && usageLimits.goals.isNearLimit}
        />
        <UsageMeter
          title="Salary Profiles"
          current={usageLimits.salaries.current}
          limit={usageLimits.salaries.limit}
          unit="profiles"
          icon={<CreditCard className="h-4 w-4 text-primary-text" />}
          showUpgradeButton={currentTier === 'Free' && usageLimits.salaries.isNearLimit}
        />
      </div>

      <div className="flex justify-center pt-12">
        <div className="bg-secondary rounded-lg p-1 flex">
          <Button
            variant={billingCycle === 'monthly' ? 'default' : 'ghost'}
            size="sm"
            aria-pressed={billingCycle === 'monthly'}
            onClick={() => setBillingCycle('monthly')}
            className="px-4"
          >
            Monthly
          </Button>
          <Button
            variant={billingCycle === 'yearly' ? 'default' : 'ghost'}
            size="sm"
            aria-pressed={billingCycle === 'yearly'}
            onClick={() => setBillingCycle('yearly')}
            className="px-4"
          >
            Yearly (Save 17%)
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 max-w-6xl mx-auto pt-8">
        {plans.map((plan) => (
          <Card
            key={plan.id}
            className={`border-border shadow-sm relative ${plan.highlighted ? 'border-primary ring-2 ring-primary/20' : ''}`}
          >
            {plan.highlighted && (
              <div className="absolute -top-3 left-1/2 transform -translate-x-1/2">
                <Badge className="bg-primary text-primary-foreground">
                  Most Popular
                </Badge>
              </div>
            )}

            <CardHeader className="text-center pb-4">
              <div className="flex justify-center mb-2">
                <div className={`p-3 rounded-full ${plan.id === 'Free' ? 'bg-muted text-muted-foreground' :
                  plan.id === 'Pro' ? 'bg-primary/15 text-primary-text' :
                    'bg-warning/15 text-warning'}`}>
                  {plan.icon}
                </div>
              </div>
              <CardTitle className="text-xl">{plan.name}</CardTitle>
              <p className="text-muted-foreground">{plan.description}</p>
              <div className="mt-4">
                <span className="text-3xl font-bold text-foreground">{plan.price}</span>
                <span className="text-muted-foreground">/month</span>
              </div>
            </CardHeader>

            <CardContent className="space-y-4">
              <div className="space-y-3">
                {plan.features.map((feature, index) => (
                  <div key={index} className="flex items-start gap-3">
                    <Check className="h-5 w-5 text-income mt-0.5 flex-shrink-0" />
                    <span className="text-sm text-foreground">{feature}</span>
                  </div>
                ))}
              </div>

              <div className="pt-4">
                <Button variant="outline" className="w-full" disabled>
                  {currentTier === plan.id ? 'Current Plan' : 'Demo only'}
                </Button>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

    </div>
  );
}
