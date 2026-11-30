import { PageContainer } from '@/components/layout/PageContainer';
import { PageHeader } from '@/components/layout/PageHeader';
import { Database } from 'lucide-react';
import { TransactionsClient, AddTransactionButton } from '@/components/features/transactions/TransactionsClient';
import { TransactionsList } from '@/components/features/transactions/TransactionsList';
import { getTransactionsPageAction, getTransactionsOverviewAction } from '@/lib/actions/transactionFetchActions';
import { unwrapPageResult } from '@/lib/utils/pageData';

export default async function TransactionsPage() {
  const [pageResult, overviewResult] = await Promise.all([
    getTransactionsPageAction(null),
    getTransactionsOverviewAction(),
  ]);
  const { rows: initialData, nextCursor: initialCursor } = unwrapPageResult(pageResult);
  const overview = unwrapPageResult(overviewResult);

  return (
    <div className="min-h-screen bg-background text-foreground pb-12">
      <PageContainer>
        <TransactionsClient initialTransactions={initialData} initialCursor={initialCursor}>
          <PageHeader
            title="Transactions"
            description="Analyze your financial movements, manage categories, and drill down into your spending habits with real-time tracking."
            icon={Database}
            action={<AddTransactionButton />}
          />
          <TransactionsList overview={overview} />
        </TransactionsClient>
      </PageContainer>
    </div>
  );
}
