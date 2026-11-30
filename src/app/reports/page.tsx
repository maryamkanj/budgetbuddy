import { getReportsDataAction } from '@/lib/actions/reports';
import { ReportsClient } from '@/components/features/reports/ReportsClient';
import { Suspense } from 'react';
import { LoadingPage } from '@/components/common/LoadingSpinner';
import { unwrapPageResult } from '@/lib/utils/pageData';

interface PageProps {
  searchParams: Promise<{ year?: string }>;
}

export default async function ReportsPage({ searchParams }: PageProps) {
  const { year: searchYear } = await searchParams;
  const currentYear = new Date().getFullYear().toString();
  const year = searchYear || currentYear;

  const data = unwrapPageResult(await getReportsDataAction(year));

  return (
    <Suspense fallback={<LoadingPage label="Loading reports..." />}>
      <ReportsClient 
        yearRows={data.yearRows}
        trendRows={data.trendRows}
        trendMonths={data.trendMonths}
        initialGoals={data.goals}
        year={year}
      />
    </Suspense>
  );
}
