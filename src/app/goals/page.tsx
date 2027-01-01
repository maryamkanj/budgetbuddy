import { PageContainer } from '@/components/layout/PageContainer';
import { PageHeader } from '@/components/layout/PageHeader';
import { PiggyBank } from 'lucide-react';
import { GoalsClient, AddGoalButton } from '@/components/features/goals/GoalsClient';
import { GoalsList } from '@/components/features/goals/GoalsList';
import { refreshGoalsAction } from '@/lib/actions/goals';
import { listWalletsAction } from '@/lib/actions/wallets';
import { unwrapPageResult } from '@/lib/utils/pageData';

export default async function GoalsPage() {
  const [goalsResult, walletsResult] = await Promise.all([refreshGoalsAction(), listWalletsAction()]);
  const initialGoals = unwrapPageResult(goalsResult);
  const wallets = unwrapPageResult(walletsResult);

  return (
    <div className="min-h-dvh bg-background text-foreground pb-20">
      <PageContainer>
        <GoalsClient wallets={wallets}>
          <PageHeader
            title="Goals Manager"
            description="Track and achieve your long-term financial targets."
            icon={PiggyBank}
            action={<AddGoalButton />}
          />
          <GoalsList initialGoals={initialGoals} wallets={wallets} />
        </GoalsClient>
      </PageContainer>
    </div>
  );
}
