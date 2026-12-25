'use client';

import { useRouter } from 'next/navigation';
import { ArrowRight, Award, CheckCircle2, Crown, Star, Zap } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { TierBadge } from '@/components/features/saas/BadgeTier';
import { TransactionUsageMeter, GoalUsageMeter, SalaryUsageMeter } from '@/components/features/saas/UsageMeter';
import { useSubscription, useUsageLimits } from '@/providers/SubscriptionProvider';

export function SubscriptionTab() {
  const router = useRouter();
  const { tier: subscriptionTier, plan: currentPlan } = useSubscription();
  const usageLimits = useUsageLimits();

  return (
    <div className="space-y-6">
      <Card className="border-border shadow-sm overflow-hidden">
        <div className="absolute top-0 right-0 p-4 opacity-5">
          <Crown className="h-24 w-24" />
        </div>
        <CardHeader className="relative">
          <div className="flex items-center justify-between">
            <div className="space-y-1">
              <CardTitle className="text-2xl flex items-center gap-2">
                {subscriptionTier === 'Free' ? <Star className="h-6 w-6 text-muted-foreground" /> :
                  subscriptionTier === 'Pro' ? <Crown className="h-6 w-6 text-primary-text" /> :
                    <Award className="h-6 w-6 text-warning" />}
                {subscriptionTier} Plan
              </CardTitle>
              <p className="text-muted-foreground">{currentPlan.description}</p>
            </div>
            <TierBadge tier={subscriptionTier} />
          </div>
        </CardHeader>
        <CardContent className="space-y-6 relative">
          <div className="flex items-baseline gap-1">
            <span className="text-3xl font-bold text-foreground">
              ${currentPlan.price.monthly}
            </span>
            <span className="text-muted-foreground">/month (demo)</span>
          </div>
          <p className="text-xs text-muted-foreground">Demo plans only. No real payments are taken and plans cannot be changed.</p>

          <div className="pt-4 border-t border-border">
            <Button onClick={() => router.push('/subscription')} className="w-full bg-primary hover:bg-primary/90">
              View demo plans
              <ArrowRight className="h-4 w-4 ml-2" />
            </Button>
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="space-y-6">
          <h2 className="font-brand font-black text-lg flex items-center gap-3">
            <Zap className="h-5 w-5 text-brand-blue" />
            Month Usage
          </h2>
          <div className="space-y-4">
            <TransactionUsageMeter current={usageLimits.transactions.current} />
            <GoalUsageMeter current={usageLimits.goals.current} />
            <SalaryUsageMeter current={usageLimits.salaries.current} />
          </div>
        </div>

        <div className="space-y-6">
          <h2 className="font-brand font-black text-lg flex items-center gap-3">
            <CheckCircle2 className="h-5 w-5 text-income" />
            Plan Benefits
          </h2>
          <Card className="border-foreground/10 shadow-premium bg-foreground/5">
            <CardContent className="p-5">
              <ul className="space-y-4">
                {currentPlan.features.slice(0, 6).map((feature, i) => (
                  <li key={i} className="flex items-center gap-3">
                    <CheckCircle2 className="h-4 w-4 text-income shrink-0" />
                    <span className="text-xs sm:text-sm text-muted-foreground capitalize">
                      {feature.replace(/_/g, ' ')}
                    </span>
                  </li>
                ))}
              </ul>
              {currentPlan.features.length > 6 && (
                <button
                  onClick={() => router.push('/subscription')}
                  className="mt-5 text-xs text-brand-accent font-bold hover:underline flex items-center gap-1.5"
                >
                  View all {currentPlan.features.length} features
                  <ArrowRight className="h-3 w-3" />
                </button>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
