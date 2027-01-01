import { Suspense } from 'react';
import { ShellLayout } from '@/components/layout/ShellLayout';
import { Toaster } from '@/components/ui/sonner';
import { SupabaseAuthProvider } from '@/providers/SupabaseAuthProvider';
import { SubscriptionProvider } from '@/providers/SubscriptionProvider';
import { CategoryProvider } from '@/providers/CategoryProvider';
import { SalaryProvider } from '@/providers/SalaryProvider';
import { GoalProvider } from '@/providers/GoalProvider';
import { getUsageStatsAction } from '@/lib/actions/usage';
import { getCurrentUser, getCurrentProfile } from '@/lib/db/auth';
import { getExchangeRate, EXCHANGE_RATE_KEY, EXCHANGE_RATE_UPDATED_KEY } from '@/lib/db/exchangeRate';
import { getCategories } from '@/lib/actions/categories';
import { RecurringRunner } from '@/components/features/recurring/RecurringRunner';

export async function AppProviders({
  children
}: {
  children: React.ReactNode;
}) {
  // Cached per request: the page and its actions reuse this user and profile.
  const user = await getCurrentUser();

  // Independent reads: run them together so a page does not wait for each in turn.
  const [profile, exchangeRate, categories, usageResult] = await Promise.all([
    user ? getCurrentProfile() : null,
    user ? getExchangeRate() : null,
    user ? getCategories() : [],
    user ? getUsageStatsAction() : { success: true as const, data: null },
  ]);

  const initialUsage = usageResult.success && usageResult.data ? usageResult.data : {
    transactions: 0,
    goals: 0,
    salaries: 0
  };

  return (
    <SupabaseAuthProvider
      initialUser={user}
      initialProfile={profile}
      initialSystemConfig={exchangeRate ? {
        [EXCHANGE_RATE_KEY]: String(exchangeRate.rate),
        ...(exchangeRate.updatedAt ? { [EXCHANGE_RATE_UPDATED_KEY]: exchangeRate.updatedAt } : {}),
      } : {}}
    >
      <SubscriptionProvider initialUsage={initialUsage}>
        <CategoryProvider initialCategories={categories}>
          <SalaryProvider>
            <GoalProvider>
              <Suspense fallback={<div className="h-dvh w-full flex items-center justify-center bg-background text-foreground">Loading...</div>}>
                <ShellLayout>
                  {children}
                </ShellLayout>
              </Suspense>
              <Toaster position="top-right" />
              <RecurringRunner />
            </GoalProvider>
          </SalaryProvider>
        </CategoryProvider>
      </SubscriptionProvider>
    </SupabaseAuthProvider>
  );
}
