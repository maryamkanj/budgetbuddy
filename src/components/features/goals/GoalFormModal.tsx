import { useEffect, useMemo } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';
import { Database } from '@/types/database';
import { amountStringSchema, currencySchema, goalTitleSchema, isoDateSchema } from '@/lib/validation';
import { formatCurrency } from '@/lib/utils/financial';
import { transferTargets, type WalletWithBalance } from '@/lib/utils/wallets';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";

type Goal = Database['public']['Tables']['goals']['Row'];

const goalSchema = z.object({
  title: goalTitleSchema,
  target_amount: amountStringSchema({ message: 'Target amount must be a positive number (max 1,000,000,000, 2 decimals)' }),
  target_currency: currencySchema,
  current_amount: amountStringSchema({ allowZero: true, message: 'Progress must be zero or a positive number (max 1,000,000,000, 2 decimals)' }),
  deadline: isoDateSchema,
  wallet_id: z.string(), // '' = manual progress
});

/** "Funded by" value for manual progress */
const MANUAL = 'manual';

type GoalFormValues = z.infer<typeof goalSchema>;

interface GoalFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: Omit<Goal, 'id' | 'user_id' | 'created_at' | 'updated_at'>) => Promise<void>;
  editingGoal: Goal | null;
  /** Wallets with balances: a goal can follow the balance of one in its currency */
  wallets?: WalletWithBalance[];
}

export function GoalFormModal({
  isOpen,
  onClose,
  onSubmit,
  editingGoal,
  wallets = [],
}: GoalFormModalProps) {
  const {
    register,
    handleSubmit,
    setValue,
    watch,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<GoalFormValues>({
    resolver: zodResolver(goalSchema),
    defaultValues: {
      title: '',
      target_amount: '',
      target_currency: 'USD',
      current_amount: '0',
      deadline: new Date(new Date().setFullYear(new Date().getFullYear() + 1)).toISOString().split('T')[0],
      wallet_id: '',
    },
  });

  useEffect(() => {
    if (!isOpen) return;

    if (editingGoal) {
      reset({
        title: editingGoal.title,
        target_amount: editingGoal.target_amount.toString(),
        target_currency: editingGoal.target_currency as 'USD' | 'LBP',
        current_amount: editingGoal.current_amount.toString(),
        deadline: editingGoal.deadline ? new Date(editingGoal.deadline).toISOString().split('T')[0] : '',
        wallet_id: editingGoal.wallet_id ?? '',
      });
    } else {
      reset({
        title: '',
        target_amount: '',
        target_currency: 'USD',
        current_amount: '0',
        deadline: new Date(new Date().setFullYear(new Date().getFullYear() + 1)).toISOString().split('T')[0],
        wallet_id: '',
      });
    }
  }, [editingGoal, isOpen, reset]);

  const onFormSubmit = async (values: GoalFormValues) => {
    try {
      // A linked goal's progress is the wallet balance (the database keeps it in step)
      const current = linkedWallet ? Math.max(0, linkedWallet.balance) : parseFloat(values.current_amount || '0');
      const target = parseFloat(values.target_amount);
      
      const goalData = {
        title: values.title,
        target_amount: target,
        target_currency: values.target_currency,
        current_amount: current,
        deadline: values.deadline,
        wallet_id: linkedWallet ? linkedWallet.id : null,
      };

      // The parent closes the modal on success; on failure it stays open with the user's input.
      await onSubmit(goalData as Omit<Goal, 'id' | 'user_id' | 'created_at' | 'updated_at'>);
    } catch (error) {
      console.error('Error in modal submit:', error);
      toast.error('Could not save the goal. Please try again.');
    }
  };

  const watchCurrency = watch('target_currency');
  const watchWallet = watch('wallet_id');

  // Wallets in the goal's currency, savings and investment first (the linked one stays even if archived)
  const walletOptions = useMemo(
    () => transferTargets(wallets, '', watchCurrency, editingGoal?.wallet_id).filter(w => w.currency === watchCurrency),
    [wallets, watchCurrency, editingGoal]
  );
  const linkedWallet = walletOptions.find(w => w.id === watchWallet) ?? null;

  // A wallet in another currency cannot fund the goal: back to manual
  useEffect(() => {
    if (watchWallet && !walletOptions.some(w => w.id === watchWallet)) setValue('wallet_id', '');
  }, [watchWallet, walletOptions, setValue]);

  // Show the wallet balance as the progress while linked
  useEffect(() => {
    if (linkedWallet) setValue('current_amount', String(Math.max(0, linkedWallet.balance)), { shouldValidate: true });
  }, [linkedWallet, setValue]);

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md text-foreground">
        <DialogHeader>
          <DialogTitle>
            {editingGoal ? 'Edit Goal' : 'New Goal'}
          </DialogTitle>
          <DialogDescription className="sr-only">Set a name, target amount and deadline for your savings goal.</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit(onFormSubmit)} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="title" className="text-xs font-bold uppercase tracking-widest text-muted-foreground ml-1">Goal Title</Label>
              <Input
                id="title"
                {...register('title')}
                placeholder="e.g., Emergency Fund, New Car"
                aria-invalid={!!errors.title}
              />
              {errors.title && <p className="text-xs text-destructive">{errors.title.message}</p>}
            </div>

            <div className="grid grid-cols-1 min-[400px]:grid-cols-2 gap-4 sm:gap-6">
              <div className="space-y-2">
                <Label htmlFor="target_amount" className="text-xs font-bold uppercase tracking-widest text-muted-foreground ml-1">Target Amount</Label>
                <div className="relative">
                  <Input
                    id="target_amount"
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    placeholder="0.00"
                    aria-invalid={!!errors.target_amount}
                    {...register('target_amount')}
                    className="font-mono font-bold text-lg pr-14"
                  />
                  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-muted-foreground" aria-hidden="true">
                    {watchCurrency}
                  </span>
                </div>
                {errors.target_amount && <p className="text-xs text-destructive">{errors.target_amount.message}</p>}
              </div>

              <div className="space-y-2">
                <Label htmlFor="target_currency_trigger" className="text-xs font-bold uppercase tracking-widest text-muted-foreground ml-1">Currency</Label>
                <Select 
                  value={watchCurrency} 
                  onValueChange={(value: 'USD' | 'LBP') => setValue('target_currency', value)}
                >
                  <SelectTrigger id="target_currency_trigger" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="USD">USD</SelectItem>
                    <SelectItem value="LBP">LBP</SelectItem>
                  </SelectContent>
                </Select>
                {errors.target_currency && <p className="text-xs text-destructive">{errors.target_currency.message}</p>}
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="wallet_trigger" className="text-xs font-bold uppercase tracking-widest text-muted-foreground ml-1">Funded By</Label>
              <Select value={watchWallet || MANUAL} onValueChange={(value) => setValue('wallet_id', value === MANUAL ? '' : value)}>
                <SelectTrigger id="wallet_trigger" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={MANUAL}>Manual: I update the progress</SelectItem>
                  {walletOptions.map(w => (
                    <SelectItem key={w.id} value={w.id}>
                      {w.name} · {formatCurrency(w.balance, w.currency)}{w.archived_at ? ' (archived)' : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground" data-testid="goal-funding-hint">
                {linkedWallet
                  ? `Linked to ${linkedWallet.name}: progress follows its balance.`
                  : walletOptions.length > 0
                    ? `Link a ${watchCurrency} wallet to track progress from its balance.`
                    : `No ${watchCurrency} wallet to link yet.`}
              </p>
            </div>

            <div className="grid grid-cols-1 min-[400px]:grid-cols-2 gap-4 sm:gap-6">
              <div className="space-y-2">
                <Label htmlFor="current_amount" className="text-xs font-bold uppercase tracking-widest text-muted-foreground ml-1">Current Progress</Label>
                <div className="relative">
                  <Input
                    id="current_amount"
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    placeholder="0.00"
                    aria-invalid={!!errors.current_amount}
                    readOnly={!!linkedWallet}
                    aria-readonly={!!linkedWallet}
                    {...register('current_amount')}
                    className={`font-mono text-lg pr-14 ${linkedWallet ? 'bg-muted/50 cursor-not-allowed' : ''}`}
                  />
                  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-muted-foreground" aria-hidden="true">
                    {watchCurrency}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground">
                  {linkedWallet ? `The balance of ${linkedWallet.name}.` : 'How much you have saved so far.'}
                </p>
                {errors.current_amount && <p className="text-xs text-destructive">{errors.current_amount.message}</p>}
              </div>

              <div className="space-y-2">
                <Label htmlFor="deadline" className="text-xs font-bold uppercase tracking-widest text-muted-foreground ml-1">Target Date</Label>
                <Input
                  id="deadline"
                  type="date"
                  aria-invalid={!!errors.deadline}
                  {...register('deadline')}
                />
                <p className="text-xs text-muted-foreground">When you want to reach the target.</p>
                {errors.deadline && <p className="text-xs text-destructive">{errors.deadline.message}</p>}
              </div>
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 sm:space-x-2 pt-4">
              <Button
                type="button"
                variant="outline"
                onClick={onClose}
                disabled={isSubmitting}
              >
                {editingGoal ? 'Discard' : 'Cancel'}
              </Button>
              <Button
                type="submit"
                disabled={isSubmitting}
              >
                {isSubmitting ? 'Saving...' : (editingGoal ? 'Save Changes' : 'Create Goal')}
              </Button>
            </div>
          </form>
      </DialogContent>
    </Dialog>
  );
}

