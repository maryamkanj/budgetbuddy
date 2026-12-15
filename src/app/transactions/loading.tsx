import { RouteSkeleton } from '@/components/common/RouteSkeletons';

export default function TransactionsLoading() {
  return <RouteSkeleton title="Transactions" description="Loading your transactions..." layout="list" />;
}
