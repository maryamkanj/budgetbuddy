import { PageContainer } from '@/components/layout/PageContainer';
import { PageHeader } from '@/components/layout/PageHeader';
import { Crown } from 'lucide-react';
import { SubscriptionClient } from '@/components/features/subscription/SubscriptionClient';

export default function SubscriptionPage() {
  return (
    <div className="min-h-dvh bg-background text-foreground pb-20">
      <PageContainer>
        <PageHeader
          title="Plans (demo, no real payments)"
          description="A showcase of plan tiers and limits. There is no billing, and plans cannot be purchased or changed."
          icon={Crown}
        />
        <SubscriptionClient />
      </PageContainer>
    </div>
  );
}
