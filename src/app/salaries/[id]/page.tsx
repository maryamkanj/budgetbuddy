import { getSalaryByIdAction } from '@/lib/actions/salaries';
import { SalaryDetailsClient } from '@/components/features/salaries/SalaryDetailsClient';
import { notFound, redirect } from 'next/navigation';

interface PageProps {
  params: Promise<{ id: string }>;
}

export default async function SalaryDetailsPage({ params }: PageProps) {
  const { id } = await params;
  const result = await getSalaryByIdAction(id);
  if (!result.success) {
    if (result.error === 'Not authenticated') redirect(`/login?redirectTo=/salaries/${encodeURIComponent(id)}`);
    if (result.error === 'Salary not found' || result.error === 'Invalid id') notFound();
    // Anything else is a server problem: salaries/error.tsx shows the retry screen.
    throw new Error(result.error);
  }

  const { salary, allocations } = result.data;
  return <SalaryDetailsClient initialSalary={salary} initialAllocations={allocations} />;
}
