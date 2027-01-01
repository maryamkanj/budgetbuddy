'use client';

import { useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useLoadingThreshold } from '@/hooks/useLoadingThreshold';
import { useSupabaseAuth } from '@/providers/SupabaseAuthProvider';
import { Button } from '@/components/ui/button';
import { ProfileTab } from '@/components/features/settings/ProfileTab';
import { ExchangeRateCard } from '@/components/features/settings/ExchangeRateCard';
import { SubscriptionTab } from '@/components/features/settings/SubscriptionTab';
import { DataTab } from '@/components/features/settings/DataTab';
import { AccountTab } from '@/components/features/settings/AccountTab';
import { PageHeader } from '@/components/layout/PageHeader';
import { PageContainer } from '@/components/layout/PageContainer';
import { LoadingPage } from '@/components/common/LoadingSpinner';

const TABS = ['profile', 'subscription', 'data', 'account'];

export default function SettingsPage() {
  const { userProfile, loading: authLoading, refreshProfile } = useSupabaseAuth();
  const [retryingProfile, setRetryingProfile] = useState(false);
  const showSkeleton = useLoadingThreshold(!userProfile, 300);
  const requestedTab = useSearchParams().get('tab');
  const activeTab = requestedTab && TABS.includes(requestedTab) ? requestedTab : 'profile';

  // Auth finished but the profile could not be loaded: offer a retry instead of an endless spinner.
  if (!authLoading && !userProfile) {
    return (
      <div className="min-h-[60vh] bg-background flex items-center justify-center p-4">
        <div className="text-center space-y-4 max-w-md">
          <h1 className="text-2xl font-bold text-foreground">Couldn&apos;t load your profile</h1>
          <p className="text-muted-foreground">Check your connection and try again.</p>
          <Button
            disabled={retryingProfile}
            onClick={async () => {
              setRetryingProfile(true);
              await refreshProfile();
              setRetryingProfile(false);
            }}
          >
            {retryingProfile ? 'Retrying...' : 'Try again'}
          </Button>
        </div>
      </div>
    );
  }

  if (!userProfile) {
    return showSkeleton ? (
      <div className="min-h-dvh bg-background flex items-center justify-center">
        <LoadingPage label="Loading settings..." />
      </div>
    ) : null;
  }

  return (
    <div className="min-h-dvh bg-background">
      <PageContainer>
        <PageHeader
          title="Settings"
          description="Manage your account, subscription, and preferences"
        />

        <div className="flex flex-col gap-6 lg:gap-8 min-h-[60vh]">
          <div className="flex-1 w-full">
            {activeTab === 'profile' && (
              <div className="space-y-6 lg:space-y-8">
                <ProfileTab userProfile={userProfile} />
                <ExchangeRateCard />
              </div>
            )}
            {activeTab === 'subscription' && <SubscriptionTab />}
            {activeTab === 'data' && <DataTab />}
            {activeTab === 'account' && <AccountTab />}
          </div>
        </div>
      </PageContainer>
    </div>
  );
}
