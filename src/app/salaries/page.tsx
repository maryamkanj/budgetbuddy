import { PageContainer } from '@/components/layout/PageContainer';
import { PageHeader } from '@/components/layout/PageHeader';
import { SalariesClient, AddSalaryButton } from '@/components/features/salaries/SalariesClient';
import { MainSalariesList } from '@/components/features/salaries/MainSalariesList';
import { refreshSalariesAction } from '@/lib/actions/salaries';
import { unwrapPageResult } from '@/lib/utils/pageData';

export default async function SalariesPage() {
  const { salaries: initialSalaries, salaryAllocations: initialAllocations, payments, wallets } =
    unwrapPageResult(await refreshSalariesAction());

  return (
    <div className="min-h-dvh bg-background text-foreground pb-12">
      <PageContainer>
        <SalariesClient 
          initialSalaries={initialSalaries} 
          initialAllocations={initialAllocations}
          payments={payments}
          wallets={wallets}
        >
          <PageHeader
            title="Salaries"
            description="Define your monthly income sources and strategically allocate percentages to categories for automatic budget tracking."
            action={<AddSalaryButton />}
          />
          <MainSalariesList />
        </SalariesClient>
      </PageContainer>
    </div>
  );
}
