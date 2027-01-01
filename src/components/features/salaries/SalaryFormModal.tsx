import { useEffect, useMemo, useRef } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Database } from '@/types/database';
import { amountStringSchema, companyNameSchema, currencySchema, salaryNameSchema } from '@/lib/validation';
import { activeWallets, type WalletWithBalance } from '@/lib/utils/wallets';
import { isFutureDate, matchingSalaryWallet, uniqueWalletName } from '@/lib/utils/salaryPay';
import { useToday } from '@/hooks/useToday';
import type { SalaryFormValues } from '@/types/salaries';

type Salary = Database['public']['Tables']['salaries']['Row'];

/** "Paid into" value that asks for a new wallet named after the salary */
export const NEW_WALLET = 'new';

const AMOUNT_MESSAGE = 'Amount must be a positive number (max 1,000,000,000, 2 decimals)';

const salarySchema = z
  .object({
    salary_name: salaryNameSchema,
    company_name: companyNameSchema.optional(),
    base_salary: amountStringSchema({ message: AMOUNT_MESSAGE }),
    currency: currencySchema,
    paid_into: z.string(),
    pay_day: z
      .string()
      .refine((v) => v === '' || (/^\d{1,2}$/.test(v) && Number(v) >= 1 && Number(v) <= 31), 'Pay day is between 1 and 31'),
    already_received: z.boolean(),
    first_payment_date: z.string(),
    first_payment_amount: z.string(),
  })
  .superRefine((v, ctx) => {
    if (!v.already_received) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v.first_payment_date)) {
      ctx.addIssue({ code: 'custom', path: ['first_payment_date'], message: 'Pick the date you received it' });
    }
    if (v.first_payment_amount !== '' && !amountStringSchema({ message: AMOUNT_MESSAGE }).safeParse(v.first_payment_amount).success) {
      ctx.addIssue({ code: 'custom', path: ['first_payment_amount'], message: AMOUNT_MESSAGE });
    }
  }) satisfies z.ZodType<SalaryFormValues>;

interface SalaryFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: SalaryFormValues) => Promise<void>;
  editingSalary?: Salary | null;
  wallets?: WalletWithBalance[];
}

export function SalaryFormModal({
  isOpen,
  onClose,
  onSubmit,
  editingSalary,
  wallets = [],
}: SalaryFormModalProps) {
  const today = useToday();
  const {
    register,
    handleSubmit,
    setValue,
    watch,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<SalaryFormValues>({
    resolver: zodResolver(salarySchema),
    defaultValues: {
      salary_name: '',
      company_name: '',
      base_salary: '',
      currency: 'USD',
      paid_into: NEW_WALLET,
      pay_day: '',
      already_received: false,
      first_payment_date: '',
      first_payment_amount: '',
    },
  });

  // Set once the user picks "Paid into" themselves; until then it follows the salary name
  const pickedWallet = useRef(false);

  useEffect(() => {
    if (!isOpen) return;
    pickedWallet.current = false;

    if (editingSalary) {
      reset({
        salary_name: editingSalary.salary_name || '',
        company_name: editingSalary.company_name || '',
        base_salary: editingSalary.base_salary.toString(),
        currency: editingSalary.currency as 'USD' | 'LBP',
        paid_into: editingSalary.wallet_id ?? '',
        pay_day: editingSalary.pay_day ? String(editingSalary.pay_day) : '',
        already_received: false,
        first_payment_date: '',
        first_payment_amount: '',
      });
    } else {
      reset({
        salary_name: '',
        company_name: '',
        base_salary: '',
        currency: 'USD',
        paid_into: NEW_WALLET,
        pay_day: '',
        already_received: false,
        first_payment_date: '',
        first_payment_amount: '',
      });
    }
  }, [editingSalary, isOpen, reset]);

  const watchCurrency = watch('currency');
  const paidInto = watch('paid_into');
  const alreadyReceived = watch('already_received');
  const salaryName = watch('salary_name');
  const usualAmount = watch('base_salary');
  const firstPaymentDate = watch('first_payment_date');

  // A salary can only be paid into a wallet of its own currency
  const walletOptions = useMemo(
    () => activeWallets(wallets).filter((w) => w.currency === watchCurrency),
    [wallets, watchCurrency]
  );
  // A new salary named like an existing wallet of its currency is paid into that wallet (no "fixed 2")
  const sameNameWallet = editingSalary ? null : matchingSalaryWallet(salaryName, watchCurrency, wallets);
  useEffect(() => {
    if (editingSalary || pickedWallet.current) return;
    const wanted = sameNameWallet?.id ?? NEW_WALLET;
    if (paidInto !== wanted) setValue('paid_into', wanted);
  }, [editingSalary, sameNameWallet, paidInto, setValue]);
  // The name the new wallet really gets (the server picks the same one)
  const newWalletName = salaryName.trim()
    ? uniqueWalletName(salaryName, activeWallets(wallets).map((w) => w.name))
    : 'named after the salary';

  const keepValue = editingSalary ? '' : NEW_WALLET;
  useEffect(() => {
    if (paidInto && paidInto !== NEW_WALLET && !walletOptions.some((w) => w.id === paidInto)) {
      setValue('paid_into', keepValue);
    }
  }, [paidInto, walletOptions, keepValue, setValue]);

  const onFormSubmit = async (values: SalaryFormValues) => {
    if (values.already_received && isFutureDate(values.first_payment_date, today)) {
      setError('first_payment_date', { message: 'The payment date cannot be in the future' });
      return;
    }
    // The parent closes the modal on success; on failure it stays open with the user's input.
    await onSubmit(values);
  };

  const toggleAlreadyReceived = (checked: boolean) => {
    setValue('already_received', checked);
    if (checked && !firstPaymentDate) setValue('first_payment_date', today);
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md text-foreground">
        <DialogHeader>
          <DialogTitle>
            {editingSalary ? 'Edit Salary' : 'New Salary Profile'}
          </DialogTitle>
          <DialogDescription className="sr-only">Enter the salary name, usual amount, currency and the wallet it is paid into.</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit(onFormSubmit)} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="salary_name" className="text-xs font-bold uppercase tracking-widest text-muted-foreground ml-1">Salary Nickname</Label>
              <Input
                id="salary_name"
                {...register('salary_name')}
                placeholder="e.g., Primary Career"
                aria-invalid={!!errors.salary_name}
              />
              {errors.salary_name && <p className="text-xs text-destructive">{errors.salary_name.message}</p>}
            </div>

            <div className="space-y-2">
              <Label htmlFor="company_name" className="text-xs font-bold uppercase tracking-widest text-muted-foreground ml-1">Company (Optional)</Label>
              <Input
                id="company_name"
                {...register('company_name')}
                placeholder="Acme Corp"
              />
              {errors.company_name && <p className="text-xs text-destructive">{errors.company_name.message}</p>}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="base_salary" className="text-xs font-bold uppercase tracking-widest text-muted-foreground ml-1">Usual Amount</Label>
                <div className="relative">
                  <Input
                    id="base_salary"
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    placeholder="0.00"
                    aria-invalid={!!errors.base_salary}
                    {...register('base_salary')}
                    className="font-mono pr-14"
                  />
                  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-muted-foreground" aria-hidden="true">
                    {watchCurrency}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground">What you normally get each month. Changing it never changes past payments.</p>
                {errors.base_salary && <p className="text-xs text-destructive">{errors.base_salary.message}</p>}
              </div>

              <div className="space-y-2">
                <Label htmlFor="currency_trigger" className="text-xs font-bold uppercase tracking-widest text-muted-foreground ml-1">Currency</Label>
                <Select 
                  value={watchCurrency} 
                  onValueChange={(value: 'USD' | 'LBP') => setValue('currency', value)}
                >
                  <SelectTrigger id="currency_trigger" className="w-full">
                    <SelectValue placeholder="USD" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="USD">USD ($)</SelectItem>
                    <SelectItem value="LBP">LBP (LL)</SelectItem>
                  </SelectContent>
                </Select>
                {errors.currency && <p className="text-xs text-destructive">{errors.currency.message}</p>}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="paid_into_trigger" className="text-xs font-bold uppercase tracking-widest text-muted-foreground ml-1">Paid Into</Label>
                <Select value={paidInto || undefined} onValueChange={(value) => { pickedWallet.current = true; setValue('paid_into', value); }}>
                  <SelectTrigger id="paid_into_trigger" className="w-full">
                    <SelectValue placeholder={editingSalary ? 'No wallet yet' : 'Choose a wallet'} />
                  </SelectTrigger>
                  <SelectContent>
                    {!editingSalary && (
                      <SelectItem value={NEW_WALLET}>New wallet: {newWalletName}</SelectItem>
                    )}
                    {walletOptions.map((w) => (
                      <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  {editingSalary && !paidInto
                    ? 'A wallet named after the salary is made when you record the next payment.'
                    : `Only ${watchCurrency} wallets are listed.`}
                </p>
              </div>

              <div className="space-y-2">
                <Label htmlFor="pay_day" className="text-xs font-bold uppercase tracking-widest text-muted-foreground ml-1">Usual Pay Day (Optional)</Label>
                <Input
                  id="pay_day"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={31}
                  step={1}
                  placeholder="e.g., 25"
                  aria-invalid={!!errors.pay_day}
                  {...register('pay_day')}
                />
                <p className="text-xs text-muted-foreground">Day of the month it usually arrives.</p>
                {errors.pay_day && <p className="text-xs text-destructive">{errors.pay_day.message}</p>}
              </div>
            </div>

            {!editingSalary && (
              <div className="space-y-3 rounded-xl border border-border/60 p-3">
                <label htmlFor="already_received" className="flex items-center gap-2 text-sm font-medium cursor-pointer">
                  <input
                    id="already_received"
                    type="checkbox"
                    className="h-4 w-4 accent-primary"
                    checked={alreadyReceived}
                    onChange={(e) => toggleAlreadyReceived(e.target.checked)}
                  />
                  I already received it
                </label>
                {alreadyReceived && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor="first_payment_date" className="text-xs font-bold uppercase tracking-widest text-muted-foreground ml-1">Date Received</Label>
                      <Input
                        id="first_payment_date"
                        type="date"
                        max={today}
                        aria-invalid={!!errors.first_payment_date}
                        {...register('first_payment_date')}
                      />
                      {errors.first_payment_date && <p className="text-xs text-destructive">{errors.first_payment_date.message}</p>}
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="first_payment_amount" className="text-xs font-bold uppercase tracking-widest text-muted-foreground ml-1">Amount Received</Label>
                      <Input
                        id="first_payment_amount"
                        type="number"
                        inputMode="decimal"
                        step="0.01"
                        placeholder={usualAmount || '0.00'}
                        aria-invalid={!!errors.first_payment_amount}
                        {...register('first_payment_amount')}
                        className="font-mono"
                      />
                      <p className="text-xs text-muted-foreground">Leave empty for the usual amount.</p>
                      {errors.first_payment_amount && <p className="text-xs text-destructive">{errors.first_payment_amount.message}</p>}
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 sm:space-x-2 pt-4">
              <Button
                type="button"
                variant="outline"
                onClick={onClose}
                disabled={isSubmitting}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={isSubmitting}
              >
                {isSubmitting ? 'Saving...' : (editingSalary ? 'Save Changes' : 'Add Salary')}
              </Button>
            </div>
          </form>
      </DialogContent>
    </Dialog>
  );
}

