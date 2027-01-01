'use client';

import React from 'react';
import { useSalariesPage } from './SalariesClient';
import { SalaryList } from './SalaryList';
import { SalaryOverview } from './SalaryOverview';
import { SalarySummaryCards } from './SalarySummaryCards';
import { latestPayment } from '@/lib/utils/salaryPay';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/common/EmptyState';
import { Wallet, Plus } from 'lucide-react';

export function MainSalariesList() {
  const {
    salaries,
    selectedSalaryId,
    setSelectedSalaryId,
    selectedSalary,
    currentAllocations,
    payments,
    wallets,
    handleRecordPayment,
    handleEditSalary,
    handleDeleteSalaryClick,
    handleAddAllocation,
    handleUpdateAllocation,
    handleDeleteAllocationClick,
    handleAddNewSalary,
    mobileMenuOpen,
    setMobileMenuOpen
  } = useSalariesPage();

  if (salaries.length === 0) {
    return (
      <EmptyState
        className="mt-8 py-16"
        icon={Wallet}
        title="No salaries defined"
        description="Add your first salary to start tracking your distribution and budget allocations."
        action={
          <Button onClick={handleAddNewSalary} className="font-bold px-8 rounded-xl">
            <Plus className="h-4 w-4 mr-2" />
            Add your first salary
          </Button>
        }
      />
    );
  }

  return (
    <div className="space-y-8 mt-8">
      <SalarySummaryCards
        salaries={salaries}
        salaryAllocations={currentAllocations}
      />

      <div className="space-y-6">
        <SalaryList
          salaries={salaries}
          selectedSalaryId={selectedSalaryId}
          onSelectSalary={setSelectedSalaryId}
          onAddNewSalary={handleAddNewSalary}
          mobileMenuOpen={mobileMenuOpen}
          setMobileMenuOpen={setMobileMenuOpen}
        />

        {selectedSalary && (
          <SalaryOverview
            selectedSalary={selectedSalary}
            allocations={currentAllocations}
            onEditSalary={handleEditSalary}
            onDeleteSalary={handleDeleteSalaryClick}
            onAddAllocation={handleAddAllocation}
            onUpdateAllocation={handleUpdateAllocation}
            onDeleteAllocation={handleDeleteAllocationClick}
            lastPayment={latestPayment(payments.filter((p) => p.salary_id === selectedSalary.id))}
            wallet={wallets.find((w) => w.id === selectedSalary.wallet_id) ?? null}
            onRecordPayment={handleRecordPayment}
          />
        )}
      </div>
    </div>
  );
}
