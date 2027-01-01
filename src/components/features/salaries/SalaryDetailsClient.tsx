'use client';

import { useState } from 'react';
import { formatDateOnly } from '@/lib/utils/date';
import { useRouter } from 'next/navigation';
import { useSalaries } from '@/providers/SalaryProvider';
import { formatCurrency } from '@/lib/utils/financial';
import { Database } from '@/types/database';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { ArrowLeft, Edit, Trash2, Plus, PieChart, HandCoins, History, CalendarClock } from 'lucide-react';
import Link from 'next/link';
import { PageContainer } from '@/components/layout/PageContainer';
import { toast } from 'sonner';
import { DeleteConfirmModal } from '@/components/common/DeleteConfirmModal';
import { safeRatioPct, sumMoney } from '@/lib/utils/money';
import { allocationAmount } from '@/lib/utils/allocations';
import { latestPayment, nextPayDate, thisPaySummary, type SalaryPayment } from '@/lib/utils/salaryPay';
import { deleteSalaryPaymentAction, type SalaryDetailsData } from '@/lib/actions/salaries';
import { RecordPaymentModal } from './RecordPaymentModal';
import { BudgetRow } from './BudgetRow';
import { setSalaryAutoPayAction } from '@/lib/actions/recurring';

type SalaryAllocation = Database['public']['Tables']['salary_allocations']['Row'];

type SalaryDetailsClientProps = SalaryDetailsData;

// Reads its data from props (not a useState copy) so router.refresh() shows new payments.
export function SalaryDetailsClient({ salary, allocations, payments, wallet, flowSinceLastPay, today, budgets, autoPay }: SalaryDetailsClientProps) {
  const { deleteSalary } = useSalaries();
  const router = useRouter();

  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [paymentModal, setPaymentModal] = useState<{ payment: SalaryPayment | null } | null>(null);
  const [paymentToDelete, setPaymentToDelete] = useState<SalaryPayment | null>(null);

  const currency = salary.currency as 'USD' | 'LBP';
  const lastPayment = latestPayment(payments);
  const thisPay = thisPaySummary(lastPayment, flowSinceLastPay, wallet?.balance ?? null);
  const expectedNext = salary.pay_day ? nextPayDate(salary.pay_day, today, lastPayment?.date ?? null) : null;

  const [savingAutoPay, setSavingAutoPay] = useState(false);
  // Shown checked right away; follows the server value after each refresh
  const [autoPayOn, setAutoPayOn] = useState(autoPay !== 'off');
  const [serverAutoPay, setServerAutoPay] = useState(autoPay);
  if (autoPay !== serverAutoPay) {
    setServerAutoPay(autoPay);
    setAutoPayOn(autoPay !== 'off');
  }
  const toggleAutoPay = async (enabled: boolean) => {
    setAutoPayOn(enabled);
    setSavingAutoPay(true);
    const result = await setSalaryAutoPayAction(salary.id, enabled);
    setSavingAutoPay(false);
    if (!result.success) {
      setAutoPayOn(!enabled);
      toast.error(result.error);
      return;
    }
    toast.success(enabled ? 'It will be recorded on its pay day' : 'Automatic recording turned off');
    router.refresh();
  };

  const confirmDeletePayment = async () => {
    if (!paymentToDelete) return;
    const result = await deleteSalaryPaymentAction(paymentToDelete.id);
    if (!result.success) {
      toast.error(result.error);
      return;
    }
    toast.success('Payment deleted');
    setPaymentToDelete(null);
    router.refresh();
  };

  const handleDeleteClick = () => {
    setShowDeleteModal(true);
  };

  const confirmDelete = async () => {
    try {
      await deleteSalary(salary.id);
      toast.success('Salary deleted successfully');
      setShowDeleteModal(false);
      router.push('/salaries');
    } catch (error) {
      console.error('Error deleting salary:', error);
      toast.error('Failed to delete salary');
    }
  };

  const amountOf = (alloc: SalaryAllocation) => allocationAmount(salary.base_salary, alloc.percentage, salary.currency);
  const totalAllocated = sumMoney(allocations.map(amountOf));
  const allocatedPercentage = safeRatioPct(totalAllocated, salary.base_salary);
  const remainingAmount = sumMoney([salary.base_salary, -totalAllocated]);
  const remainingPercentage = 100 - allocatedPercentage;
  const budgetOf = new Map(budgets.map(b => [b.allocationId, b]));
  const budgetsFrom = budgets[0]?.from ?? null;

  return (
    <>
      <PageContainer maxWidth="7xl" className="space-y-6 lg:space-y-6">

        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div className="flex items-start gap-3">
            <Button asChild variant="outline" size="sm" className="mt-1 border-foreground/10 hover:bg-foreground/5">
              <Link href="/salaries">
                <ArrowLeft className="h-4 w-4 mr-2" />
                Back
              </Link>
            </Button>
            <div>
              <h1 className="text-2xl font-bold text-foreground">
                {salary.salary_name || 'Salary Details'}
              </h1>
              <p className="text-muted-foreground mt-1">
                Created on {formatDateOnly(salary.created_at)}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 w-full sm:w-auto">
            <Button
              onClick={() => setPaymentModal({ payment: null })}
              className="flex-1 sm:flex-none"
            >
              <HandCoins className="h-4 w-4 mr-2" />
              Record payment
            </Button>
            <Button
              variant="outline"
              onClick={() => router.push(`/salaries?salary=${salary.id}`)}
              className="flex-1 sm:flex-none"
            >
              <Edit className="h-4 w-4 mr-2" />
              Edit
            </Button>
            <Button
              variant="destructive"
              onClick={handleDeleteClick}
              className="flex-1 sm:flex-none"
            >
              <Trash2 className="h-4 w-4 mr-2" />
              Delete
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,18rem),1fr))] gap-4 md:gap-6">
          <Card className="border border-foreground/10 shadow-sm bg-card/70 backdrop-blur-md">
            <CardHeader className="pb-4">
              <CardTitle className="text-lg flex items-center gap-2">
                <div className="bg-secondary-foreground/10 p-2 rounded-lg backdrop-blur-md">
                  <PieChart className="h-4 w-4 text-brand-blue" />
                </div>
                Salary Details
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <p className="text-sm text-muted-foreground mb-1">Usual Amount</p>
                <p className="text-2xl font-mono font-bold text-foreground [overflow-wrap:anywhere]">
                  {formatCurrency(salary.base_salary, currency)}
                </p>
              </div>
              <div className="flex flex-wrap gap-x-8 gap-y-3">
                <div>
                  <p className="text-sm text-muted-foreground mb-1">Currency</p>
                  <p className="text-lg font-medium text-foreground">{salary.currency}</p>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground mb-1">Paid Into</p>
                  <p className="text-lg font-medium text-foreground [overflow-wrap:anywhere]">{wallet?.name ?? 'No wallet yet'}</p>
                </div>
                {salary.pay_day && (
                  <div>
                    <p className="text-sm text-muted-foreground mb-1">Usual Pay Day</p>
                    <p className="text-lg font-medium text-foreground">Day {salary.pay_day}</p>
                  </div>
                )}
                <div>
                  <p className="text-sm text-muted-foreground mb-1">Created On</p>
                  <p className="text-lg font-medium text-foreground">
                    {formatDateOnly(salary.created_at)}
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="border border-foreground/10 shadow-sm bg-card/70 backdrop-blur-md">
            <CardHeader className="pb-4">
              <CardTitle className="text-lg flex items-center gap-2">
                <div className="bg-secondary-foreground/10 p-2 rounded-lg backdrop-blur-md">
                  <PieChart className="h-4 w-4 text-brand-accent" />
                </div>
                Allocation Summary
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <div className="flex flex-wrap justify-between gap-x-3 text-sm mb-2">
                  <span className="text-muted-foreground font-medium">Allocated</span>
                  <span className="font-mono font-semibold text-foreground">
                    {formatCurrency(totalAllocated, salary.currency as 'USD' | 'LBP')}
                    <span className="text-muted-foreground ml-1">
                      ({allocatedPercentage.toFixed(1)}%)
                    </span>
                  </span>
                </div>
                <Progress value={allocatedPercentage} className="h-2 bg-foreground/10" />
              </div>

              <div>
                <div className="flex flex-wrap justify-between gap-x-3 text-sm mb-2">
                  <span className="text-muted-foreground font-medium">Remaining</span>
                  <span className="font-mono font-semibold text-foreground">
                    {formatCurrency(remainingAmount, salary.currency as 'USD' | 'LBP')}
                    <span className="text-muted-foreground ml-1">
                      ({remainingPercentage.toFixed(1)}%)
                    </span>
                  </span>
                </div>
                <Progress value={remainingPercentage} className="h-2 bg-brand-blue/20" />
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,18rem),1fr))] gap-4 md:gap-6">
          <Card className="border border-foreground/10 shadow-sm bg-card/70 backdrop-blur-md" data-testid="this-pay">
            <CardHeader className="pb-4">
              <CardTitle className="text-lg flex items-center gap-2">
                <div className="bg-secondary-foreground/10 p-2 rounded-lg backdrop-blur-md">
                  <HandCoins className="h-4 w-4 text-income" />
                </div>
                This Pay
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {thisPay ? (
                <dl className="space-y-3">
                  <div className="flex flex-wrap justify-between gap-x-3">
                    <dt className="text-muted-foreground">Received on {formatDateOnly(thisPay.receivedOn)}</dt>
                    <dd className="font-mono font-semibold text-foreground" data-testid="this-pay-received">{formatCurrency(thisPay.received, currency)}</dd>
                  </div>
                  <div className="flex flex-wrap justify-between gap-x-3">
                    <dt className="text-muted-foreground">Spent since then from {wallet?.name ?? 'this wallet'}</dt>
                    <dd className="font-mono font-semibold text-foreground" data-testid="this-pay-spent">{formatCurrency(thisPay.spentSince, currency)}</dd>
                  </div>
                  <div className="flex flex-wrap justify-between gap-x-3 border-t border-border/60 pt-3">
                    <dt className="font-medium text-foreground">Left now</dt>
                    <dd className="font-mono font-bold text-foreground" data-testid="this-pay-left">{formatCurrency(thisPay.leftNow, currency)}</dd>
                  </div>
                </dl>
              ) : (
                <p className="text-muted-foreground">No payment recorded yet. Use Record payment when it arrives.</p>
              )}
              <label htmlFor="auto_pay" className="flex items-start gap-2 text-sm cursor-pointer">
                <input
                  id="auto_pay"
                  type="checkbox"
                  className="mt-0.5 h-4 w-4 accent-primary"
                  checked={autoPayOn}
                  disabled={savingAutoPay || (!salary.pay_day && !autoPayOn)}
                  onChange={(e) => toggleAutoPay(e.target.checked)}
                />
                <span>
                  <span className="font-medium text-foreground">Record automatically on pay day</span>
                  <span className="block text-xs text-muted-foreground" data-testid="auto-pay-hint">
                    {!salary.pay_day
                      ? 'Set the usual pay day (Edit) to turn this on.'
                      : autoPay === 'paused'
                        ? 'Paused: resume it under Repeating on the transactions page.'
                        : `The usual amount is added to ${wallet?.name ?? 'its wallet'} on day ${salary.pay_day}, unless you already recorded a payment that month.`}
                  </span>
                </span>
              </label>
              {expectedNext && (
                <p className="flex items-center gap-2 text-sm text-muted-foreground" data-testid="next-pay">
                  <CalendarClock className="h-4 w-4 shrink-0" />
                  Next pay expected around {formatDateOnly(expectedNext)}
                </p>
              )}
            </CardContent>
          </Card>

          <Card className="border border-foreground/10 shadow-sm bg-card/70 backdrop-blur-md">
            <CardHeader className="pb-4">
              <CardTitle className="text-lg flex items-center gap-2">
                <div className="bg-secondary-foreground/10 p-2 rounded-lg backdrop-blur-md">
                  <History className="h-4 w-4 text-brand-blue" />
                </div>
                Payment History
              </CardTitle>
            </CardHeader>
            <CardContent>
              {payments.length === 0 ? (
                <p className="text-muted-foreground">Payments you record show up here with the date they arrived.</p>
              ) : (
                <ul className="divide-y divide-border/60" aria-label="Payment history">
                  {payments.map((p) => (
                    <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2" data-testid="salary-payment">
                      <span className="text-foreground" data-testid="salary-payment-date">{formatDateOnly(p.date)}</span>
                      <span className="flex items-center gap-1">
                        <span className="font-mono font-semibold text-income mr-2" data-testid="salary-payment-amount">+{formatCurrency(p.amount, currency)}</span>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          onClick={() => setPaymentModal({ payment: p })}
                          aria-label={`Edit payment of ${formatDateOnly(p.date)}`}
                          title="Edit payment"
                        >
                          <Edit className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          onClick={() => setPaymentToDelete(p)}
                          aria-label={`Delete payment of ${formatDateOnly(p.date)}`}
                          title="Delete payment"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>

        <Card className="border border-foreground/10 shadow-sm bg-card/70 backdrop-blur-md">
          <CardHeader>
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
              <CardTitle className="text-xl">Allocations</CardTitle>
              <Button
                size="sm"
                onClick={() => router.push(`/salaries?salary=${salary.id}`)}
                className="bg-gradient-to-r from-brand-blue to-brand-accent text-white hover:brightness-110 shadow-lg shadow-brand-blue/20 w-full sm:w-auto"
              >
                <Plus className="h-4 w-4 mr-2" />
                Add Allocation
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {allocations.length === 0 ? (
              <div className="text-center py-8 border border-foreground/10 border-dashed rounded-lg bg-brand-card/50">
                <PieChart className="h-12 w-12 mx-auto text-muted-foreground opacity-50 mb-3" />
                <p className="text-muted-foreground mb-1 text-lg font-semibold">No allocations yet</p>
                <p className="text-muted-foreground mb-4 text-sm">Split this salary into categories like rent, savings or food.</p>
                <Button
                  onClick={() => router.push(`/salaries?salary=${salary.id}`)}
                  className="bg-gradient-to-r from-brand-blue to-brand-accent text-white hover:brightness-110"
                >
                  <Plus className="h-4 w-4 mr-2" />
                  Add Your First Allocation
                </Button>
              </div>
            ) : (
              <div className="space-y-3">
                {budgetsFrom && (
                  <p className="text-sm text-muted-foreground" data-testid="budgets-period">
                    Budgets count spending from {wallet?.name ?? 'the salary wallet'} since {formatDateOnly(budgetsFrom)}.
                  </p>
                )}
                {allocations.map((allocation) => {
                  const budget = budgetOf.get(allocation.id);
                  return (
                    <div
                      key={allocation.id}
                      className="p-4 border border-foreground/10 rounded-lg bg-foreground/5 hover:bg-foreground/10 transition-colors duration-300 space-y-3"
                      data-testid="allocation-row"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex-1 min-w-0">
                          <h2 className="font-semibold text-foreground break-words">{allocation.category}</h2>
                          <p className="text-sm text-muted-foreground mt-1">
                            {allocation.percentage}% of salary
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="font-mono font-bold text-brand-blue">
                            {formatCurrency(amountOf(allocation), salary.currency as 'USD' | 'LBP')}
                          </p>
                          <p className="text-sm text-muted-foreground mt-0.5">
                            {safeRatioPct(amountOf(allocation), salary.base_salary).toFixed(1)}% of total
                          </p>
                        </div>
                      </div>
                      {budget ? (
                        <BudgetRow budget={budget} />
                      ) : !allocation.category_id ? (
                        <p className="text-xs text-muted-foreground">Plan only: not matched to spending.</p>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </PageContainer>

      <DeleteConfirmModal
        isOpen={showDeleteModal}
        onClose={() => setShowDeleteModal(false)}
        onConfirm={confirmDelete}
        title="Delete Salary"
        description="Are you sure you want to delete this salary and all its allocations? This action cannot be undone."
        itemName={salary.salary_name || undefined}
      />

      <RecordPaymentModal
        isOpen={paymentModal !== null}
        onClose={() => setPaymentModal(null)}
        salary={salary}
        payment={paymentModal?.payment ?? null}
      />

      <DeleteConfirmModal
        isOpen={paymentToDelete !== null}
        onClose={() => setPaymentToDelete(null)}
        onConfirm={confirmDeletePayment}
        title="Delete Payment"
        description="Remove this payment? The wallet balance goes down by its amount."
        itemName={paymentToDelete ? formatDateOnly(paymentToDelete.date) : undefined}
      />
    </>
  );
}
