import { PageContainer } from '@/components/layout/PageContainer';
import { PageHeader } from '@/components/layout/PageHeader';
import { Skeleton } from '@/components/ui/skeleton';

type Layout = 'dashboard' | 'list' | 'cards' | 'salaries' | 'reports';

interface RouteSkeletonProps {
  title: string;
  description: string;
  layout: Layout;
}

function StatRow({ count = 4 }: { count?: number }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
      {Array.from({ length: count }).map((_, i) => (
        <Skeleton key={i} className="h-32 rounded-xl border border-border" />
      ))}
    </div>
  );
}

function Body({ layout }: { layout: Layout }) {
  switch (layout) {
    case 'dashboard':
      return (
        <>
          <StatRow />
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            <div className="lg:col-span-2 space-y-8">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <Skeleton className="h-64 rounded-xl" />
                <Skeleton className="h-64 rounded-xl" />
              </div>
              <Skeleton className="h-96 rounded-xl" />
            </div>
            <div className="space-y-8">
              <Skeleton className="h-64 rounded-xl" />
              <Skeleton className="h-32 rounded-xl" />
            </div>
          </div>
        </>
      );
    case 'list':
      return (
        <>
          <StatRow />
          <Skeleton className="h-20 rounded-xl" />
          <div className="space-y-4">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-24 rounded-xl" />
            ))}
          </div>
        </>
      );
    case 'cards':
      return (
        <>
          <StatRow />
          <Skeleton className="h-16 rounded-xl" />
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {Array.from({ length: 3 }).map((_, i) => (
              <Skeleton key={i} className="h-72 rounded-2xl" />
            ))}
          </div>
        </>
      );
    case 'salaries':
      return (
        <>
          <StatRow count={3} />
          <Skeleton className="h-16 rounded-xl" />
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Skeleton className="h-80 rounded-xl" />
            <Skeleton className="h-80 rounded-xl" />
          </div>
        </>
      );
    case 'reports':
      return (
        <>
          <Skeleton className="h-14 rounded-xl" />
          <StatRow />
          <Skeleton className="h-96 rounded-xl" />
        </>
      );
  }
}

export function RouteSkeleton({ title, description, layout }: RouteSkeletonProps) {
  return (
    <div className="min-h-dvh bg-background text-foreground pb-12" role="status" aria-busy="true">
      <PageContainer>
        <PageHeader title={title} description={description} />
        <Body layout={layout} />
      </PageContainer>
    </div>
  );
}
