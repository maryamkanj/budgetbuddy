'use client';

import { ErrorFallback } from '@/components/common/ErrorFallback';

export default function SalariesError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return <ErrorFallback error={error} reset={reset} title="Couldn't load your salaries" />;
}
