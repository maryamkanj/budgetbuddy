import { PageContainer } from '@/components/layout/PageContainer';
import { PageHeader } from '@/components/layout/PageHeader';
import { PiggyBank, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import Link from 'next/link';
import { getDashboardDataAction } from '@/lib/actions/dashboard';
import { DashboardClient } from '@/components/features/dashboard/DashboardClient';
import { unwrapPageResult } from '@/lib/utils/pageData';
import { PeriodSwitch } from '@/components/common/PeriodSwitch';
import { parsePeriod } from '@/lib/utils/periods';

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ period?: string }> }) {
  const period = parsePeriod((await searchParams).period);
  const dashData = unwrapPageResult(await getDashboardDataAction(period));

  return (
    <div className="min-h-dvh bg-background text-foreground pb-12">
      <PageContainer>
        <PageHeader
          title="Financial Dashboard"
          description="Here's a summary of your financial status"
          icon={PiggyBank}
          action={
            <Button asChild className="w-full sm:w-auto bg-gradient-to-br from-primary via-primary/90 to-primary/80 text-white hover:translate-y-[-1px] active:translate-y-[0px] shadow-lg shadow-primary/20 transition-all duration-300 rounded-xl px-6 font-semibold">
              <Link href="/transactions">
                <Plus className="h-4 w-4 mr-2 stroke-[3px]" />
                Add Transaction
              </Link>
            </Button>
          }
        />

        <PeriodSwitch value={period} className="mb-6" />

        <DashboardClient
          initialTransactions={dashData.transactions}
          initialGoals={dashData.goals}
          initialSalaries={dashData.salaries}
          stats={dashData.stats}
          wallets={dashData.wallets}
          budgets={dashData.budgets}
        />
      </PageContainer>
    </div>
  );
}
