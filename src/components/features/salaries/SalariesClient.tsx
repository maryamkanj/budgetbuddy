'use client';

import { createContext, useContext, useState, useMemo, useEffect, useCallback } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useSalaries } from '@/providers/SalaryProvider';
import { useSubscription } from '@/providers/SubscriptionProvider';
import { SalaryFormModal, NEW_WALLET } from '@/components/features/salaries/SalaryFormModal';
import { RecordPaymentModal } from '@/components/features/salaries/RecordPaymentModal';
import { SALARY_DELETE_DESCRIPTION, salaryDeletedMessage, type SalaryPayment } from '@/lib/utils/salaryPay';
import type { WalletWithBalance } from '@/lib/utils/wallets';
import { DeleteConfirmModal } from '@/components/common/DeleteConfirmModal';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { 
  Salary, 
  SalaryAllocation, 
  SalaryFormValues, 
  SalaryAllocationUpdate,
  AllocationFormValues,
  SalariesContextType 
} from '@/types/salaries';
import { toast } from 'sonner';
import { errorMessage } from '@/lib/utils/errorMessage';

const SalariesContext = createContext<SalariesContextType | undefined>(undefined);

export function useSalariesPage() {
  const context = useContext(SalariesContext);
  if (!context) throw new Error('useSalariesPage must be used within SalariesClient');
  return context;
}

export function AddSalaryButton() {
  const { handleAddNewSalary } = useSalariesPage();
  return (
    <Button
      onClick={handleAddNewSalary}
      className="w-full sm:w-auto bg-gradient-to-br from-primary via-primary/95 to-primary/90 text-white shadow-lg shadow-primary/20 rounded-xl px-8 h-12 font-bold text-sm tracking-tight transition-all hover:translate-y-[-1px] active:translate-y-[0px] hover:shadow-xl hover:shadow-primary/30 flex items-center justify-center gap-2 group"
    >
      <Plus className="h-4 w-4 group-hover:rotate-90 transition-transform duration-300" />
      Add New Salary
    </Button>
  );
}

export function SalariesClient({
  children,
  initialSalaries = [],
  initialAllocations = [],
  payments = [],
  wallets = []
}: {
  children: React.ReactNode;
  initialSalaries?: Salary[];
  initialAllocations?: SalaryAllocation[];
  payments?: SalaryPayment[];
  wallets?: WalletWithBalance[];
}) {
  const router = useRouter();
  const {
    salaries,
    salaryAllocations,
    initializeSalaries,
    createSalary,
    updateSalary,
    deleteSalary,
    createSalaryAllocation,
    updateSalaryAllocation,
    deleteSalaryAllocation
  } = useSalaries();

  const { plan } = useSubscription();

  // ?salary=<id> preselects a salary (links from the detail page)
  const requestedSalaryId = useSearchParams().get('salary');

  // UI State
  const [selectedSalaryId, setSelectedSalaryId] = useState<string | null>(null);
  const [showSalaryForm, setShowSalaryForm] = useState(false);
  const [editingSalary, setEditingSalary] = useState<Salary | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [showDeleteSalaryModal, setShowDeleteSalaryModal] = useState(false);
  const [allocationToDelete, setAllocationToDelete] = useState<string | null>(null);
  const [payingSalary, setPayingSalary] = useState<Salary | null>(null);

  // Initialize global provider with server data
  useEffect(() => {
    initializeSalaries(initialSalaries, initialAllocations);
    if (!selectedSalaryId && initialSalaries.length > 0) {
      const requested = initialSalaries.find(s => s.id === requestedSalaryId);
      setSelectedSalaryId((requested ?? initialSalaries[0]).id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialSalaries, initialAllocations, initializeSalaries]);

  const selectedSalary = useMemo(() =>
    selectedSalaryId ? salaries.find(s => s.id === selectedSalaryId) || null : null
    , [salaries, selectedSalaryId]);

  const currentAllocations = useMemo(() => {
    const filtered = selectedSalaryId ? salaryAllocations.filter(a => a.salary_id === selectedSalaryId) : [];
    return filtered;
  }, [salaryAllocations, selectedSalaryId]);

  const handleSalarySubmit = useCallback(async (data: SalaryFormValues) => {
    const toastId = toast.loading(editingSalary ? 'Updating salary...' : 'Creating salary...');
    try {
      const baseSalary = parseFloat(data.base_salary);
      const salaryData = {
        base_salary: baseSalary,
        currency: data.currency,
        salary_name: data.salary_name,
        company_name: data.company_name || null,
        pay_day: data.pay_day ? Number(data.pay_day) : null,
      };

      if (editingSalary) {
        const walletChanged = data.paid_into !== '' && data.paid_into !== editingSalary.wallet_id;
        await updateSalary(editingSalary.id, walletChanged ? { ...salaryData, wallet_id: data.paid_into } : salaryData);
        toast.success('Salary updated!', { id: toastId });
      } else {
        if (salaries.length >= plan.limits.salaries) {
          toast.error('Plan limit reached', { id: toastId });
          return;
        }
        const res = await createSalary({
          ...salaryData,
          ...(data.paid_into && data.paid_into !== NEW_WALLET ? { wallet_id: data.paid_into } : {}),
          ...(data.already_received
            ? {
                first_payment: {
                  date: data.first_payment_date,
                  amount: data.first_payment_amount ? parseFloat(data.first_payment_amount) : baseSalary,
                },
              }
            : {}),
        });
        setSelectedSalaryId(res.salary.id);
        if (res.paymentWarning) {
          toast.warning(`Salary created, but the payment was not recorded: ${res.paymentWarning}`, { id: toastId });
        } else {
          toast.success('Salary created!', { id: toastId });
        }
      }
      setShowSalaryForm(false);
      setEditingSalary(null);
      // Wallets, balances and payments come from the server
      router.refresh();
    } catch (err: unknown) {
      toast.error(errorMessage(err, 'Operation failed'), { id: toastId });
    }
  }, [editingSalary, plan.limits.salaries, salaries.length, createSalary, updateSalary, router]);

  const handleRecordPayment = useCallback((s: Salary) => {
    setPayingSalary(s);
  }, []);

  const handleAddNewSalary = useCallback(() => {
    setEditingSalary(null);
    setShowSalaryForm(true);
  }, []);

  const handleEditSalary = useCallback((s: Salary) => {
    setEditingSalary(s);
    setShowSalaryForm(true);
  }, []);

  const handleDeleteSalaryClick = useCallback(() => {
    if (selectedSalaryId) setShowDeleteSalaryModal(true);
  }, [selectedSalaryId]);

  const confirmDeleteSalary = useCallback(async () => {
    if (!selectedSalaryId) return;
    const toastId = toast.loading('Deleting...');
    try {
      const result = await deleteSalary(selectedSalaryId);
      router.refresh(); // the wallet list changes when its empty wallet went too
      
      // Auto-select the next available salary
      const remainingSalaries = salaries.filter(s => s.id !== selectedSalaryId);
      if (remainingSalaries.length > 0) {
        // Select the first remaining salary
        setSelectedSalaryId(remainingSalaries[0].id);
      } else {
        // No salaries left, set to null
        setSelectedSalaryId(null);
      }
      
      setShowDeleteSalaryModal(false);
      toast.success(salaryDeletedMessage(result), { id: toastId });
    } catch (err: unknown) {
      toast.error(errorMessage(err, 'Deletion failed'), { id: toastId });
    }
  }, [selectedSalaryId, deleteSalary, salaries, router]);

  const handleAddAllocation = useCallback(async (allocation: AllocationFormValues) => {
    if (!selectedSalaryId || !selectedSalary) return;
    const toastId = toast.loading('Adding...');
    try {
      const percentage = allocation.percentage ?? 0;
      const category = allocation.category ?? 'Uncategorized';
      // allocated_amount is derived on the server from base_salary x percentage
      await createSalaryAllocation({
        salary_id: selectedSalaryId,
        category: category,
        category_id: allocation.category_id ?? null,
        percentage: percentage,
      });
      toast.success('Allocation added', { id: toastId });
    } catch (err: unknown) {
      toast.error(errorMessage(err, 'Addition failed'), { id: toastId });
    }
  }, [selectedSalaryId, selectedSalary, createSalaryAllocation]);

  const handleUpdateAllocation = useCallback(async (id: string, data: SalaryAllocationUpdate) => {
    const toastId = toast.loading('Updating...');
    try {
      await updateSalaryAllocation(id, data);
      toast.success('Allocation updated', { id: toastId });
      return true;
    } catch (err: unknown) {
      toast.error(errorMessage(err, 'Update failed'), { id: toastId });
      return false;
    }
  }, [updateSalaryAllocation]);

  const handleDeleteAllocationClick = useCallback((id: string) => {
    setAllocationToDelete(id);
  }, []);

  const confirmDeleteAllocation = useCallback(async () => {
    if (!allocationToDelete) return;
    const toastId = toast.loading('Deleting...');
    try {
      await deleteSalaryAllocation(allocationToDelete);
      setAllocationToDelete(null);
      toast.success('Allocation removed', { id: toastId });
    } catch (err: unknown) {
      toast.error(errorMessage(err, 'Removal failed'), { id: toastId });
    }
  }, [allocationToDelete, deleteSalaryAllocation]);

  const allocationToDeleteName = useMemo(
    () => salaryAllocations.find(a => a.id === allocationToDelete)?.category,
    [salaryAllocations, allocationToDelete]
  );

  const contextValue = useMemo(() => ({
    salaries,
    salaryAllocations,
    selectedSalaryId,
    setSelectedSalaryId,
    selectedSalary,
    currentAllocations,
    initializeSalaries,
    createSalary,
    updateSalary,
    deleteSalary,
    createSalaryAllocation,
    deleteSalaryAllocation,
    handleAddNewSalary,
    handleEditSalary,
    handleDeleteSalaryClick,
    handleAddAllocation,
    handleUpdateAllocation,
    handleDeleteAllocationClick,
    payments,
    wallets,
    handleRecordPayment,
    mobileMenuOpen,
    setMobileMenuOpen
  }), [
    salaries,
    salaryAllocations,
    selectedSalaryId,
    selectedSalary,
    currentAllocations,
    initializeSalaries,
    createSalary,
    updateSalary,
    deleteSalary,
    createSalaryAllocation,
    deleteSalaryAllocation,
    handleAddNewSalary,
    handleEditSalary,
    handleDeleteSalaryClick,
    handleAddAllocation,
    handleUpdateAllocation,
    handleDeleteAllocationClick,
    payments,
    wallets,
    handleRecordPayment,
    mobileMenuOpen,
    setMobileMenuOpen
  ]);

  return (
    <SalariesContext.Provider value={contextValue}>
      {children}

      <SalaryFormModal
        isOpen={showSalaryForm}
        onClose={() => setShowSalaryForm(false)}
        onSubmit={handleSalarySubmit}
        editingSalary={editingSalary}
        wallets={wallets}
      />

      <RecordPaymentModal
        isOpen={payingSalary !== null}
        onClose={() => setPayingSalary(null)}
        salary={payingSalary}
      />

      <DeleteConfirmModal
        isOpen={showDeleteSalaryModal}
        onClose={() => setShowDeleteSalaryModal(false)}
        onConfirm={confirmDeleteSalary}
        title="Delete Salary"
        description={SALARY_DELETE_DESCRIPTION}
        itemName={selectedSalary?.salary_name || undefined}
      />

      <DeleteConfirmModal
        isOpen={allocationToDelete !== null}
        onClose={() => setAllocationToDelete(null)}
        onConfirm={confirmDeleteAllocation}
        title="Delete Allocation"
        description="Are you sure you want to remove this category allocation?"
        itemName={allocationToDeleteName}
      />
    </SalariesContext.Provider>
  );
}
