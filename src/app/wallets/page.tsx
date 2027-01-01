import { PageContainer } from '@/components/layout/PageContainer';
import { WalletsClient } from '@/components/features/wallets/WalletsClient';
import { listWalletsAction } from '@/lib/actions/wallets';
import { unwrapPageResult } from '@/lib/utils/pageData';

export default async function WalletsPage() {
  const wallets = unwrapPageResult(await listWalletsAction());

  return (
    <div className="min-h-dvh bg-background text-foreground pb-20">
      <PageContainer>
        <WalletsClient wallets={wallets} />
      </PageContainer>
    </div>
  );
}
