import { PageContainer } from '@/components/layout/PageContainer';
import { PageHeader } from '@/components/layout/PageHeader';
import { PiggyBank } from 'lucide-react';
import { GoalsClient, AddGoalButton } from '@/components/features/goals/GoalsClient';
import { GoalsList } from '@/components/features/goals/GoalsList';
import { refreshGoalsAction } from '@/lib/actions/goals';
import { unwrapPageResult } from '@/lib/utils/pageData';

export default async function GoalsPage() {
  const initialGoals = unwrapPageResult(await refreshGoalsAction());

  return (
    <div className="min-h-screen bg-background text-foreground pb-20">
      <PageContainer>
        <GoalsClient>
          <PageHeader
            title="Goals Manager"
            description="Track and achieve your long-term financial targets."
            icon={PiggyBank}
            action={<AddGoalButton />}
          />
          <GoalsList initialGoals={initialGoals} />
        </GoalsClient>
      </PageContainer>
    </div>
  );
}
