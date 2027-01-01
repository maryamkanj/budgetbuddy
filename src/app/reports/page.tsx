import { getReportsDataAction } from '@/lib/actions/reports';
import { ReportsClient } from '@/components/features/reports/ReportsClient';
import { Suspense } from 'react';
import { LoadingPage } from '@/components/common/LoadingSpinner';
import { unwrapPageResult } from '@/lib/utils/pageData';
import { yearSchema } from '@/lib/validation';

interface PageProps {
  searchParams: Promise<{ year?: string | string[] }>;
}

export default async function ReportsPage({ searchParams }: PageProps) {
  const { year: searchYear } = await searchParams;
  // A missing or nonsense ?year= falls back to the current year instead of erroring.
  const parsedYear = yearSchema.safeParse(searchYear);
  const year = parsedYear.success ? parsedYear.data : new Date().getFullYear().toString();

  const data = unwrapPageResult(await getReportsDataAction(year));

  return (
    <Suspense fallback={<LoadingPage label="Loading reports..." />}>
      <ReportsClient 
        yearRows={data.yearRows}
        trendRows={data.trendRows}
        trendMonths={data.trendMonths}
        walletRows={data.walletSpending}
        initialGoals={data.goals}
        year={year}
      />
    </Suspense>
  );
}
