import type { Metadata } from 'next';
import Link from 'next/link';
import { SearchX } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/common/EmptyState';
import { PageContainer } from '@/components/layout/PageContainer';

export const metadata: Metadata = { title: 'Page not found' };

export default function NotFound() {
  return (
    <PageContainer maxWidth="3xl">
      <EmptyState
        className="mt-8 py-16"
        icon={SearchX}
        title="Page not found"
        description="This page does not exist, or the item was deleted."
        action={
          <Button asChild className="font-bold px-8 rounded-xl">
            <Link href="/dashboard">Go to Dashboard</Link>
          </Button>
        }
      />
    </PageContainer>
  );
}
