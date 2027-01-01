'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { amountStringSchema } from '@/lib/validation';
import { recordSalaryPaymentAction, updateSalaryPaymentAction } from '@/lib/actions/salaries';
import { isFutureDate, type SalaryPayment } from '@/lib/utils/salaryPay';
import { useToday } from '@/hooks/useToday';
import type { Salary } from '@/types/salaries';

const paymentFormSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Pick the date you received it'),
  amount: amountStringSchema({ message: 'Amount must be a positive number (max 1,000,000,000, 2 decimals)' }),
});

type PaymentFormValues = z.infer<typeof paymentFormSchema>;

interface RecordPaymentModalProps {
  isOpen: boolean;
  onClose: () => void;
  salary: Pick<Salary, 'id' | 'salary_name' | 'base_salary' | 'currency'> | null;
  /** Set to edit a recorded payment instead of recording a new one */
  payment?: SalaryPayment | null;
}

/** Records a payday (date received + real amount) or corrects a recorded one. */
export function RecordPaymentModal({ isOpen, onClose, salary, payment }: RecordPaymentModalProps) {
  const router = useRouter();
  const today = useToday();
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<PaymentFormValues>({
    resolver: zodResolver(paymentFormSchema),
    defaultValues: { date: '', amount: '' },
  });

  useEffect(() => {
    if (!isOpen || !salary) return;
    reset(
      payment
        ? { date: payment.date, amount: String(payment.amount) }
        : { date: today, amount: String(salary.base_salary) }
    );
  }, [isOpen, salary, payment, today, reset]);

  const onFormSubmit = async (values: PaymentFormValues) => {
    if (!salary) return;
    if (isFutureDate(values.date, today)) {
      setError('date', { message: 'The payment date cannot be in the future' });
      return;
    }
    const input = { date: values.date, amount: Number(values.amount) };
    const result = payment
      ? await updateSalaryPaymentAction(payment.id, input)
      : await recordSalaryPaymentAction(salary.id, input);
    if (!result.success) {
      toast.error(result.error);
      return;
    }
    toast.success(payment ? 'Payment updated' : 'Payment recorded');
    onClose();
    router.refresh();
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md text-foreground">
        <DialogHeader>
          <DialogTitle>{payment ? 'Edit payment' : 'Record payment'}</DialogTitle>
          <DialogDescription>
            {salary?.salary_name ?? 'Salary'}: the date it arrived and the amount you actually got (bonus or partial month included).
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit(onFormSubmit)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="payment_date" className="text-xs font-bold uppercase tracking-widest text-muted-foreground ml-1">Date Received</Label>
              <Input id="payment_date" type="date" max={today} aria-invalid={!!errors.date} {...register('date')} />
              {errors.date && <p className="text-xs text-destructive">{errors.date.message}</p>}
            </div>
            <div className="space-y-2">
              <Label htmlFor="payment_amount" className="text-xs font-bold uppercase tracking-widest text-muted-foreground ml-1">Amount</Label>
              <div className="relative">
                <Input
                  id="payment_amount"
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  aria-invalid={!!errors.amount}
                  {...register('amount')}
                  className="font-mono pr-14"
                />
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-muted-foreground" aria-hidden="true">
                  {salary?.currency}
                </span>
              </div>
              {errors.amount && <p className="text-xs text-destructive">{errors.amount.message}</p>}
            </div>
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 sm:space-x-2 pt-2">
            <Button type="button" variant="outline" onClick={onClose} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'Saving...' : payment ? 'Save payment' : 'Record payment'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
