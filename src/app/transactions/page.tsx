import { PageContainer } from '@/components/layout/PageContainer';
import { PageHeader } from '@/components/layout/PageHeader';
import { Database } from 'lucide-react';
import { TransactionsClient, AddTransactionButton } from '@/components/features/transactions/TransactionsClient';
import { TransactionsList } from '@/components/features/transactions/TransactionsList';
import { getTransactionsPageAction, getTransactionsOverviewAction } from '@/lib/actions/transactionFetchActions';
import { listWalletsAction } from '@/lib/actions/wallets';
import { unwrapPageResult } from '@/lib/utils/pageData';
import { parsePeriod } from '@/lib/utils/periods';

export default async function TransactionsPage({ searchParams }: { searchParams: Promise<{ period?: string }> }) {
  const period = parsePeriod((await searchParams).period);
  const [pageResult, overviewResult, walletsResult] = await Promise.all([
    getTransactionsPageAction(null),
    getTransactionsOverviewAction(period),
    listWalletsAction(),
  ]);
  const wallets = unwrapPageResult(walletsResult);
  const { rows: initialData, nextCursor: initialCursor } = unwrapPageResult(pageResult);
  const overview = unwrapPageResult(overviewResult);

  return (
    <div className="min-h-dvh bg-background text-foreground pb-12">
      <PageContainer>
        <TransactionsClient initialTransactions={initialData} initialCursor={initialCursor} wallets={wallets}>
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
