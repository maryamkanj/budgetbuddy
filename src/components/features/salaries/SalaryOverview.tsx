'use client';

import React, { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { DollarSign, Trash2, Edit, PieChart, HandCoins, History } from 'lucide-react';
import Link from 'next/link';
import { AllocationForm } from './AllocationForm';
import { AllocationDistribution, type AllocationEditForm } from './AllocationDistribution';
import { Database } from '@/types/database';
import { formatCurrency } from '@/lib/utils/financial';
import { formatDateOnly } from '@/lib/utils/date';
import type { SalaryPayment } from '@/lib/utils/salaryPay';
import type { WalletWithBalance } from '@/lib/utils/wallets';

type Salary = Database['public']['Tables']['salaries']['Row'];
type SalaryAllocation = Database['public']['Tables']['salary_allocations']['Row'];

interface SalaryOverviewProps {
  selectedSalary: Salary | null;
  allocations: SalaryAllocation[];
  onEditSalary: (salary: Salary) => void;
  onDeleteSalary: () => void;
  onAddAllocation: (allocation: { category: string; category_id: string | null; percentage: number }) => void;
  onUpdateAllocation: (id: string, data: { category: string; category_id: string | null; percentage: number }) => Promise<boolean>;
  onDeleteAllocation: (id: string) => void;
  /** The most recent payment of this salary */
  lastPayment?: SalaryPayment | null;
  /** The wallet the salary is paid into */
  wallet?: WalletWithBalance | null;
  onRecordPayment?: (salary: Salary) => void;
}

export function SalaryOverview({
  selectedSalary,
  allocations,
  onEditSalary,
  onDeleteSalary,
  onAddAllocation,
  onUpdateAllocation,
  onDeleteAllocation,
  lastPayment = null,
  wallet = null,
  onRecordPayment
}: SalaryOverviewProps) {
  const [editingAllocationId, setEditingAllocationId] = useState<string | null>(null);
  const [editAllocationForm, setEditAllocationForm] = useState<AllocationEditForm>({ category: '', category_id: null, percentage: 0 });

  if (!selectedSalary) return null;

  const handleEditAllocation = (allocation: SalaryAllocation) => {
    setEditingAllocationId(allocation.id);
    setEditAllocationForm({
      category: allocation.category,
      category_id: allocation.category_id,
      percentage: allocation.percentage || 0
    });
  };

  const handleUpdateAllocation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAllocationId) return;
    const ok = await onUpdateAllocation(editingAllocationId, {
      category: editAllocationForm.category.trim(),
      category_id: editAllocationForm.category_id,
      percentage: editAllocationForm.percentage
    });
    if (ok) setEditingAllocationId(null);
  };

  const handleDeleteAllocation = (id: string) => {
    setEditingAllocationId(null);
    onDeleteAllocation(id);
  };

  return (
    <Card className="border border-foreground/10 shadow-sm bg-card/70 backdrop-blur-md rounded-2xl">
      <CardHeader className="pb-4">
        <div className="flex justify-between items-start gap-4">
          <div>
            <CardTitle className="text-xl flex items-center gap-2">
              <DollarSign className="h-5 w-5 text-primary-text" />
              {selectedSalary.salary_name || 'Salary Details'}
            </CardTitle>
            <CardDescription className="text-sm text-muted-foreground mt-1">
              {selectedSalary.company_name && `${selectedSalary.company_name} • `}
              Manage your allocations
            </CardDescription>
          </div>
          <div className="flex gap-2">
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={onDeleteSalary}
              className="text-muted-foreground hover:text-muted-foreground hover:bg-card"
              title="Delete salary"
              aria-label="Delete salary"
            >
              <Trash2 className="h-4 w-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={() => onEditSalary(selectedSalary)}
              title="Edit salary"
              aria-label="Edit salary"
            >
              <Edit className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent className="pt-0 px-3 sm:px-6">
        <div className="space-y-4">
          <div className="@container bg-primary/10 p-4 rounded-lg">
            <div className="flex flex-col items-center text-center">
              <p className="max-w-full text-[length:clamp(1.25rem,9cqi,1.875rem)] font-bold text-foreground [overflow-wrap:anywhere]">
                {formatCurrency(selectedSalary.base_salary || 0, selectedSalary.currency as 'USD' | 'LBP')}
              </p>
              <p className="text-sm text-muted-foreground mt-1">
                Usual monthly amount • {selectedSalary.currency}
              </p>
              <div className="mt-3 flex items-center gap-4 text-sm">
                <div className="flex items-center gap-1">
                  <div className="w-2 h-2 rounded-full bg-income"></div>
                  <span className="text-muted-foreground">Active</span>
                </div>
                <div className="text-muted-foreground">
                  {allocations.length} allocation{allocations.length !== 1 ? 's' : ''}
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border/60 p-3" data-testid="salary-pay-status">
            <div className="space-y-0.5 text-sm min-w-0">
              <p>
                {lastPayment
                  ? <>Last paid <span className="font-semibold" data-testid="salary-last-paid">{formatDateOnly(lastPayment.date)}</span></>
                  : <span className="text-muted-foreground">No payment recorded yet</span>}
              </p>
              <p className="text-muted-foreground [overflow-wrap:anywhere]">
                {wallet
                  ? <>Paid into {wallet.name}: <span className="font-semibold text-foreground" data-testid="salary-wallet-balance">{formatCurrency(wallet.balance, wallet.currency)}</span></>
                  : 'No wallet linked yet'}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" asChild>
                <Link href={`/salaries/${selectedSalary.id}`}>
                  <History className="h-4 w-4" />
                  Payment history
                </Link>
              </Button>
              {onRecordPayment && (
                <Button size="sm" onClick={() => onRecordPayment(selectedSalary)}>
                  <HandCoins className="h-4 w-4" />
                  Record payment
                </Button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,18rem),1fr))] gap-4">
              {/* Allocation Form Container */}
              <Card className="border border-foreground/10 shadow-sm bg-card/70 backdrop-blur-md rounded-2xl">
                <CardHeader className="pb-4">
                  <CardTitle className="text-lg flex items-center gap-2 font-bold">
                    <DollarSign className="h-5 w-5 text-primary-text" />
                    Add Allocation
                  </CardTitle>
                </CardHeader>
                <CardContent className="px-4 sm:px-6 pt-0 h-full pb-6">
                  <AllocationForm 
                    salary={selectedSalary} 
                    allocations={allocations} 
                    onAddAllocation={onAddAllocation}
                    compact={true}
                  />
                </CardContent>
              </Card>
              
              {/* Pie Chart Container */}
              <Card className="border border-foreground/10 shadow-sm bg-card/70 backdrop-blur-md rounded-2xl">
                <CardHeader className="pb-4">
                  <CardTitle className="text-lg flex items-center gap-2 font-bold">
                    <PieChart className="h-5 w-5 text-primary-text" />
                    Allocation Distribution
                  </CardTitle>
                </CardHeader>
                <CardContent className="px-4 sm:px-6 pt-0 h-full">
                  <AllocationDistribution
                    selectedSalary={selectedSalary}
                    allocations={allocations}
                    editingAllocationId={editingAllocationId}
                    editAllocationForm={editAllocationForm}
                    setEditAllocationForm={setEditAllocationForm}
                    setEditingAllocationId={setEditingAllocationId}
                    handleEditAllocation={handleEditAllocation}
                    handleUpdateAllocation={handleUpdateAllocation}
                    handleDeleteAllocation={handleDeleteAllocation}
                  />
                </CardContent>
              </Card>
            </div>
        </div>
      </CardContent>
    </Card>
  );
}
