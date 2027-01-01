import { PageContainer } from '@/components/layout/PageContainer';
import { PageHeader } from '@/components/layout/PageHeader';
import { Database } from 'lucide-react';
import { TransactionsClient, AddTransactionButton } from '@/components/features/transactions/TransactionsClient';
import { TransactionsList } from '@/components/features/transactions/TransactionsList';
import { getTransactionsPageAction, getTransactionsOverviewAction, getFilteredSummaryAction } from '@/lib/actions/transactionFetchActions';
import { filtersToQuery, hasFilters, parseTransactionFilters } from '@/lib/utils/transactionFilters';
import { listWalletsAction } from '@/lib/actions/wallets';
import { listRecurringAction } from '@/lib/actions/recurring';
import { RecurringList } from '@/components/features/recurring/RecurringList';
import { getUserToday } from '@/lib/db/aggregates';
import { unwrapPageResult } from '@/lib/utils/pageData';
import { parsePeriod } from '@/lib/utils/periods';

type SearchParams = Record<string, string | string[] | undefined>;

export default async function TransactionsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  const period = parsePeriod(params.period);
  const filters = parseTransactionFilters(params);
  const filtered = hasFilters(filters);
  const [pageResult, overviewResult, walletsResult, summaryResult, recurringResult, today] = await Promise.all([
    getTransactionsPageAction(null, filters),
    getTransactionsOverviewAction(period),
    listWalletsAction(),
    filtered ? getFilteredSummaryAction(filters) : Promise.resolve(null),
    listRecurringAction(),
    getUserToday(),
  ]);
  const recurring = unwrapPageResult(recurringResult);
  const filteredSummary = summaryResult ? unwrapPageResult(summaryResult) : null;
  const wallets = unwrapPageResult(walletsResult);
  const { rows: initialData, nextCursor: initialCursor } = unwrapPageResult(pageResult);
  const overview = unwrapPageResult(overviewResult);

  return (
    <div className="min-h-dvh bg-background text-foreground pb-12">
      <PageContainer>
        <TransactionsClient
          initialTransactions={initialData}
          initialCursor={initialCursor}
          wallets={wallets}
          filters={filters}
          filterKey={filtersToQuery(filters)}
          filteredSummary={filteredSummary}
        >
          <PageHeader
            title="Transactions"
            description="Analyze your financial movements, manage categories, and drill down into your spending habits with real-time tracking."
            icon={Database}
            action={<AddTransactionButton />}
          />
          <RecurringList rules={recurring} wallets={wallets} today={today} />
          <TransactionsList overview={overview} />
        </TransactionsClient>
      </PageContainer>
    </div>
  );
}
