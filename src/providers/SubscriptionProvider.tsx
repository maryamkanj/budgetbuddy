'use client';

import { createContext, useContext, useState, ReactNode, useMemo, useCallback } from 'react';
import { useSupabaseAuth } from '@/providers/SupabaseAuthProvider';
import {
    SubscriptionTier,
    SubscriptionLimits,
    SubscriptionPlan,
    SUBSCRIPTION_PLANS,
    canUseCustomCategories,
    isUnlimited
} from '@/lib/config/plans';

export type { SubscriptionTier, SubscriptionLimits, SubscriptionPlan };

export interface UsageData {
    transactions: number;
    goals: number;
    salaries: number;
}

export interface SubscriptionContextType {
    tier: SubscriptionTier;
    plan: SubscriptionPlan;
    usage: UsageData;

    trackUsage: (type: keyof UsageData, amount?: number, isTotal?: boolean) => void;
    getUsagePercentage: (type: keyof UsageData) => number;
    isNearLimit: (type: keyof UsageData) => boolean;
    isAtLimit: (type: keyof UsageData) => boolean;
}


const SubscriptionContext = createContext<SubscriptionContextType | undefined>(undefined);

export function SubscriptionProvider({
    children,
    initialUsage
}: {
    children: ReactNode;
    initialUsage?: UsageData;
}) {
    const { userProfile } = useSupabaseAuth();

    // Derived, not copied into state: the server render must already show the real plan.
    const tier: SubscriptionTier = userProfile?.subscription_tier ?? 'Free';
    const [usage, setUsage] = useState<UsageData>(initialUsage || {
        transactions: 0,
        goals: 0,
        salaries: 0
    });

    const plan = SUBSCRIPTION_PLANS[tier];

    const trackUsage = useCallback((type: keyof UsageData, amount: number = 1, isTotal: boolean = false) => {
        setUsage(prev => ({
            ...prev,
            [type]: isTotal ? amount : prev[type] + amount
        }));
    }, []);

    const getUsagePercentage = useCallback((type: keyof UsageData): number => {
        const limit = plan.limits[type];
        if (isUnlimited(limit)) return 0;
        return Math.min((usage[type] / limit) * 100, 100);
    }, [plan.limits, usage]);

    const isNearLimit = useCallback((type: keyof UsageData): boolean => {
        return getUsagePercentage(type) >= 80;
    }, [getUsagePercentage]);

    const isAtLimit = useCallback((type: keyof UsageData): boolean => {
        const limit = plan.limits[type];
        if (isUnlimited(limit)) return false;
        return usage[type] >= limit;
    }, [plan.limits, usage]);

    const value: SubscriptionContextType = useMemo(() => ({
        tier,
        plan,
        usage,
        trackUsage,
        getUsagePercentage,
        isNearLimit,
        isAtLimit,
    }), [
        tier,
        plan,
        usage,
        trackUsage,
        getUsagePercentage,
        isNearLimit,
        isAtLimit,
    ]);

    return (
        <SubscriptionContext.Provider value={value}>
            {children}
        </SubscriptionContext.Provider>
    );
}

export function useSubscription(): SubscriptionContextType {
    const context = useContext(SubscriptionContext);
    if (context === undefined) {
        throw new Error('useSubscription must be used within a SubscriptionProvider');
    }
    return context;
}

export function useFeatureAccess() {
    const { tier } = useSubscription();
    return useMemo(() => ({ hasCustomCategories: canUseCustomCategories(tier) }), [tier]);
}

export function useUsageLimits() {
    const { plan, usage, getUsagePercentage, isNearLimit, isAtLimit } = useSubscription();

    return useMemo(() => ({
        transactions: {
            current: usage.transactions,
            limit: plan.limits.transactions,
            percentage: getUsagePercentage('transactions'),
            isNearLimit: isNearLimit('transactions'),
            isAtLimit: isAtLimit('transactions')
        },
        goals: {
            current: usage.goals,
            limit: plan.limits.goals,
            percentage: getUsagePercentage('goals'),
            isNearLimit: isNearLimit('goals'),
            isAtLimit: isAtLimit('goals')
        },
        salaries: {
            current: usage.salaries,
            limit: plan.limits.salaries,
            percentage: getUsagePercentage('salaries'),
            isNearLimit: isNearLimit('salaries'),
            isAtLimit: isAtLimit('salaries')
        }
    }), [usage, plan.limits, getUsagePercentage, isNearLimit, isAtLimit]);
}
