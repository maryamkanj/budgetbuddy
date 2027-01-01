import { useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { X, Plus, AlertTriangle } from 'lucide-react';
import { toast } from 'sonner';
import { useFeatureAccess } from '@/providers/SubscriptionProvider';
import Link from 'next/link';
import { Category, CategoryKind } from '@/lib/actions/categoryConstants';
import { kindForType } from '@/lib/utils/category';
import { TYPE_LABEL } from '@/lib/utils/transactionFilters';
import { localToday } from '@/lib/utils/goals';
import { Database } from '@/types/database';
import { amountStringSchema, currencySchema, isoDateSchema, transactionNoteSchema, userCategorySchema } from '@/lib/validation';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { errorMessage } from '@/lib/utils/errorMessage';
import { formatCurrency } from '@/lib/utils/financial';
import { sumMoney, type Currency } from '@/lib/utils/money';
import { defaultWalletFor, suggestedToAmount, transferFields, transferTargets, walletDelta, type WalletWithBalance } from '@/lib/utils/wallets';
import { useExchangeRate } from '@/hooks/useExchangeRate';

type Transaction = Database['public']['Tables']['transactions']['Row'];

type TxType = 'Spending' | 'Income' | 'Saving';

const transactionSchema = z.object({
  type: z.enum(['Spending', 'Income', 'Saving']),
  currency: currencySchema,
  amount: amountStringSchema({ message: 'Amount must be a positive number (max 1,000,000,000, 2 decimals)' }),
  date: isoDateSchema,
  category_id: z.string(), // checked in onFormSubmit (empty is valid while typing a new category)
  wallet_id: z.string(), // empty: the database uses (or creates) the default wallet for the currency
  to_wallet_id: z.string(), // Saving only: where the money goes
  to_amount: z.string(), // Saving between currencies: the amount received, checked in onFormSubmit
  note: transactionNoteSchema.optional(),
  customCategoryName: userCategorySchema.or(z.literal('')).optional(),
});

type TransactionFormValues = z.infer<typeof transactionSchema>;

interface TransactionFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: TransactionInput) => Promise<void>;
  editingTransaction: Transaction | null;
  categories: Category[];
  addCategory: (name: string, kind: CategoryKind) => Promise<Category>;
  /** All wallets with balances (archived ones are only shown when the edited row uses one). */
  wallets: WalletWithBalance[];
  /** Wallet of the most recent spending or income, preselected for new entries. */
  lastUsedWalletId?: string | null;
  /** Starting values for a new entry (e.g. the Transfer button on /wallets) */
  preset?: { type?: TxType; wallet_id?: string } | null;
}

export type TransactionInput = Pick<Transaction, 'category_id' | 'amount' | 'currency' | 'type' | 'note' | 'date'> & {
  /** Omitted when the user has no wallet to pick: the database uses (or creates) the default one. */
  wallet_id?: string;
  /** Saving: the wallet the money goes to (null for other types) */
  to_wallet_id?: string | null;
  /** Saving between currencies: the amount received, in the target wallet's currency */
  to_amount?: number | null;
  /** New entries only: repeat it every month on the same day, optionally until a date */
  repeat?: { until: string | null };
};

/** The wallet to preselect for a currency: last used, then the default rule, then any. */
function pickWallet(
  wallets: WalletWithBalance[],
  currency: Currency,
  lastUsedWalletId: string | null | undefined
): string {
  const active = wallets.filter(w => w.archived_at === null && w.currency === currency);
  const last = active.find(w => w.id === lastUsedWalletId);
  return (last ?? defaultWalletFor(active, currency, 'spend') ?? active[0])?.id ?? '';
}

/** Currency and wallet for a new entry: the last used wallet decides the currency. */
function initialWallet(wallets: WalletWithBalance[], lastUsedWalletId: string | null | undefined): { currency: Currency; wallet_id: string } {
  const active = wallets.filter(w => w.archived_at === null);
  const start = active.find(w => w.id === lastUsedWalletId)
    ?? defaultWalletFor(active, 'USD', 'spend')
    ?? active[0];
  return start ? { currency: start.currency, wallet_id: start.id } : { currency: 'USD', wallet_id: '' };
}

function firstOfKind(categories: Category[], kind: CategoryKind): string {
  return categories.find(c => c.kind === kind)?.id ?? '';
}

export function TransactionFormModal({
  isOpen,
  onClose,
  onSubmit,
  editingTransaction,
  categories,
  addCategory,
  wallets,
  lastUsedWalletId,
  preset,
}: TransactionFormModalProps) {
  const { hasCustomCategories } = useFeatureAccess();
  const rate = useExchangeRate();
  const [showCustomCategory, setShowCustomCategory] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  // Once the user types the amount received, it is no longer prefilled from the rate
  const [toAmountEdited, setToAmountEdited] = useState(false);
  // "Repeats monthly" (new entries only)
  const [repeat, setRepeat] = useState(false);
  const [repeatUntil, setRepeatUntil] = useState('');

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    reset,
    formState: { errors },
  } = useForm<TransactionFormValues>({
    resolver: zodResolver(transactionSchema),
    defaultValues: {
      type: 'Spending',
      currency: 'USD',
      amount: '',
      date: localToday(),
      category_id: firstOfKind(categories, 'expense'),
      wallet_id: '',
      to_wallet_id: '',
      to_amount: '',
      note: '',
      customCategoryName: '',
    },
  });

  const watchType = watch('type');
  const watchCategory = watch('category_id');
  const watchCurrency = watch('currency');
  const watchWallet = watch('wallet_id');
  const watchAmount = watch('amount');
  const watchToWallet = watch('to_wallet_id');
  const watchToAmount = watch('to_amount');
  const kind = kindForType(watchType);
  const options = useMemo(() => categories.filter(c => c.kind === kind), [categories, kind]);

  useEffect(() => {
    if (!isOpen) return;

    if (editingTransaction) {
      reset({
        type: editingTransaction.type,
        currency: editingTransaction.currency,
        amount: editingTransaction.amount.toString(),
        date: editingTransaction.date,
        category_id: editingTransaction.category_id,
        wallet_id: editingTransaction.wallet_id,
        to_wallet_id: editingTransaction.to_wallet_id ?? '',
        to_amount: editingTransaction.to_amount != null ? String(editingTransaction.to_amount) : '',
        note: editingTransaction.note || '',
        customCategoryName: '',
      });
      // A stored amount received is what really arrived: keep it
      setToAmountEdited(editingTransaction.exchange_rate != null);
      setShowCustomCategory(false);
    } else {
      const presetWallet = wallets.find(w => w.id === preset?.wallet_id && w.archived_at === null);
      reset({
        type: preset?.type ?? 'Spending',
        ...(presetWallet ? { currency: presetWallet.currency, wallet_id: presetWallet.id } : initialWallet(wallets, lastUsedWalletId)),
        to_wallet_id: '',
        to_amount: '',
        amount: '',
        date: localToday(),
        category_id: firstOfKind(categories, kindForType(preset?.type ?? 'Spending')),
        note: '',
        customCategoryName: '',
      });
      setToAmountEdited(false);
      setShowCustomCategory(false);
    }
    setRepeat(false);
    setRepeatUntil('');
    // categories and wallets are read once on open; later list changes must not reset the form
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingTransaction, isOpen, reset]);

  // Keep the selected category valid for the current type (expense vs saving)
  useEffect(() => {
    if (!isOpen || showCustomCategory) return;
    if (!options.some(c => c.id === watchCategory)) {
      setValue('category_id', options[0]?.id ?? '');
    }
  }, [options, isOpen, watchCategory, showCustomCategory, setValue]);

  // Wallets that can be picked: in use, plus the edited row's own wallet even if archived
  const selectableWallets = useMemo(
    () => wallets.filter(w => w.archived_at === null || w.id === editingTransaction?.wallet_id),
    [wallets, editingTransaction]
  );
  const walletsInCurrency = selectableWallets.filter(w => w.currency === watchCurrency);
  const selectedWallet = walletsInCurrency.find(w => w.id === watchWallet);
  const isSaving = watchType === 'Saving';

  // Saving: where the money can go (never the source wallet), savings and investment first
  const targets = useMemo(
    () => (selectedWallet ? transferTargets(selectableWallets, selectedWallet.id, selectedWallet.currency, editingTransaction?.to_wallet_id) : []),
    [selectableWallets, selectedWallet, editingTransaction]
  );
  const targetWallet = targets.find(w => w.id === watchToWallet);
  const crossCurrency = isSaving && !!selectedWallet && !!targetWallet && targetWallet.currency !== selectedWallet.currency;
  const canTransfer = isSaving && !!selectedWallet && targets.length > 0;

  // Keep a valid target: the current one, else the first (a savings wallet when there is one)
  useEffect(() => {
    if (!isOpen || !isSaving) return;
    if (!targets.some(w => w.id === watchToWallet)) setValue('to_wallet_id', targets[0]?.id ?? '');
  }, [isOpen, isSaving, targets, watchToWallet, setValue]);

  // Prefill the amount received at the app rate until the user types their own
  useEffect(() => {
    if (!isOpen || !crossCurrency || toAmountEdited || !selectedWallet || !targetWallet) return;
    const amount = Number(watchAmount);
    const next = watchAmount.trim() !== '' && Number.isFinite(amount) && amount > 0
      ? String(suggestedToAmount(amount, selectedWallet.currency, targetWallet.currency, rate))
      : '';
    if (next !== watchToAmount) setValue('to_amount', next);
  }, [isOpen, crossCurrency, toAmountEdited, selectedWallet, targetWallet, watchAmount, watchToAmount, rate, setValue]);

  const handleToWalletChange = (id: string) => {
    setValue('to_wallet_id', id);
    setToAmountEdited(false);
  };

  const handleWalletChange = (id: string) => {
    const wallet = selectableWallets.find(w => w.id === id);
    if (!wallet) return;
    setValue('wallet_id', id);
    setValue('currency', wallet.currency);
  };

  const handleCurrencyChange = (currency: Currency) => {
    setValue('currency', currency);
    if (selectableWallets.find(w => w.id === watchWallet)?.currency !== currency) {
      setValue('wallet_id', pickWallet(wallets, currency, lastUsedWalletId));
    }
  };

  // Live balance of the chosen wallet after this entry (overspending is allowed, only warned about)
  const balanceAfter = useMemo(() => {
    const amount = Number(watchAmount);
    if (!selectedWallet || watchAmount.trim() === '' || !Number.isFinite(amount) || amount <= 0) return null;
    const before = editingTransaction
      ? sumMoney([selectedWallet.balance, -walletDelta(selectedWallet.id, editingTransaction)])
      : selectedWallet.balance;
    return sumMoney([before, watchType === 'Income' ? amount : -amount]);
  }, [selectedWallet, watchAmount, watchType, editingTransaction]);

  // Saving without a second wallet yet: the database picks (or creates) the default pair
  const savingHint = useMemo(() => {
    const active = wallets.filter(w => w.archived_at === null);
    const from = defaultWalletFor(active, watchCurrency, 'spend')?.name ?? `Main (${watchCurrency})`;
    const to = defaultWalletFor(active, watchCurrency, 'save')?.name ?? `Savings (${watchCurrency})`;
    return `Moves the money from ${from} to ${to}.`;
  }, [wallets, watchCurrency]);

  const onFormSubmit = async (values: TransactionFormValues) => {
    setIsSubmitting(true);
    try {
      let categoryId = values.category_id;

      if (showCustomCategory && values.customCategoryName?.trim()) {
        if (!hasCustomCategories) {
          toast.error(
            <div className="flex flex-col gap-1">
              <span className="font-bold">Pro Feature</span>
              <span>Custom categories are available on the Pro plan.</span>
              <Link href="/subscription" className="text-primary-text hover:underline text-sm font-semibold">Upgrade now</Link>
            </div>
          );
          return;
        }

        try {
          const created = await addCategory(values.customCategoryName.trim(), kindForType(values.type));
          categoryId = created.id;
          // Use the category we just created so a retry after a failed save doesn't recreate it
          setShowCustomCategory(false);
          setValue('category_id', created.id);
          setValue('customCategoryName', '');
        } catch (err) {
          toast.error(errorMessage(err, 'Failed to create category'));
          return;
        }
      }

      if (!categoryId) {
        toast.error('Please select a category');
        return;
      }

      let walletFields: Pick<TransactionInput, 'wallet_id' | 'to_wallet_id' | 'to_amount'> = {};
      const from = selectableWallets.find(w => w.id === values.wallet_id && w.currency === values.currency);
      if (values.type === 'Saving') {
        const to = targets.find(w => w.id === values.to_wallet_id);
        if (from && to) {
          const toAmount = Number(values.to_amount);
          if (from.currency !== to.currency && !(values.to_amount.trim() !== '' && Number.isFinite(toAmount) && toAmount > 0)) {
            toast.error('Enter the amount received');
            return;
          }
          walletFields = transferFields(from, to, from.currency !== to.currency ? toAmount : null);
        }
      } else if (from) {
        walletFields = { wallet_id: from.id, to_wallet_id: null, to_amount: null };
      }

      if (repeat && repeatUntil && repeatUntil < values.date) {
        toast.error('The end date must be after the date');
        return;
      }

      const transactionData: TransactionInput = {
        category_id: categoryId,
        amount: parseFloat(values.amount),
        currency: values.currency,
        type: values.type,
        note: values.note || null,
        date: values.date,
        ...walletFields,
        ...(repeat && !editingTransaction ? { repeat: { until: repeatUntil || null } } : {}),
      };

      // The parent closes the modal on success; on failure it stays open with the user's input.
      await onSubmit(transactionData);
    } catch (error) {
      console.error('Error in modal submit:', error);
      toast.error('Could not save the transaction. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };


  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {editingTransaction ? 'Edit Transaction' : 'New Transaction'}
          </DialogTitle>
          <DialogDescription className="sr-only">Enter the type, amount, category and date of the transaction.</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit(onFormSubmit)} className="space-y-4">
          <div className="grid grid-cols-1 min-[400px]:grid-cols-2 gap-4 sm:gap-6">
            <div className="space-y-2">
              <Label htmlFor="type-trigger" className="text-xs font-bold uppercase tracking-widest text-muted-foreground ml-1">Type</Label>
              <Select
                value={watchType}
                onValueChange={(value: TxType) => {
                  setValue('type', value);
                }}
              >
                <SelectTrigger id="type-trigger" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Spending">Spending</SelectItem>
                  <SelectItem value="Income">Income</SelectItem>
                  <SelectItem value="Saving">{TYPE_LABEL.Saving}</SelectItem>
                </SelectContent>
              </Select>
              {errors.type && <p className="text-xs text-destructive">{errors.type.message}</p>}
            </div>

            <div className="space-y-2">
              <Label htmlFor="currency-trigger" className="text-xs font-bold uppercase tracking-widest text-muted-foreground ml-1">Currency</Label>
              <Select
                value={watchCurrency}
                onValueChange={(value: Currency) => handleCurrencyChange(value)}
              >
                <SelectTrigger id="currency-trigger" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="USD">USD</SelectItem>
                  <SelectItem value="LBP">LBP</SelectItem>
                </SelectContent>
              </Select>
              {errors.currency && <p className="text-xs text-destructive">{errors.currency.message}</p>}
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="wallet-trigger" className="text-xs font-bold uppercase tracking-widest text-muted-foreground ml-1">
              {watchType === 'Income' ? 'Paid into' : isSaving ? 'From wallet' : 'Pay from'}
            </Label>
            {walletsInCurrency.length > 0 ? (
              <Select value={selectedWallet ? watchWallet : ''} onValueChange={handleWalletChange}>
                <SelectTrigger id="wallet-trigger" className="w-full">
                  <SelectValue placeholder="Choose a wallet" />
                </SelectTrigger>
                <SelectContent>
                  {selectableWallets.map(w => (
                    <SelectItem key={w.id} value={w.id}>
                      {w.name} · {w.currency}{w.archived_at ? ' (archived)' : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <p className="rounded-xl border border-dashed border-border px-3 py-2 text-xs text-muted-foreground">
                {isSaving
                  ? savingHint
                  : <>No {watchCurrency} wallet yet: a &quot;Main ({watchCurrency})&quot; wallet will be created.</>}{' '}
                <Link href="/wallets" className="text-primary-text hover:underline">Manage wallets</Link>
              </p>
            )}
            {balanceAfter !== null && selectedWallet && (
              <p
                data-testid="balance-after"
                className={`flex items-center gap-1.5 text-xs font-medium ${balanceAfter < 0 ? 'text-destructive' : 'text-muted-foreground'}`}
                aria-live="polite"
              >
                {balanceAfter < 0 && <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
                <span>
                  Balance after: <span className="font-mono font-bold">{formatCurrency(balanceAfter, selectedWallet.currency)}</span>
                  {balanceAfter < 0 && ' · This wallet will go below zero'}
                </span>
              </p>
            )}
          </div>

          {isSaving && selectedWallet && (
            canTransfer ? (
              <div className="space-y-2">
                <Label htmlFor="to-wallet-trigger" className="text-xs font-bold uppercase tracking-widest text-muted-foreground ml-1">To wallet</Label>
                <Select value={targetWallet ? watchToWallet : ''} onValueChange={handleToWalletChange}>
                  <SelectTrigger id="to-wallet-trigger" className="w-full">
                    <SelectValue placeholder="Choose a wallet" />
                  </SelectTrigger>
                  <SelectContent>
                    {targets.map(w => (
                      <SelectItem key={w.id} value={w.id}>
                        {w.name} · {w.currency}{w.archived_at ? ' (archived)' : ''}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : (
              <p className="rounded-xl border border-dashed border-border px-3 py-2 text-xs text-muted-foreground">
                {savingHint}{' '}
                <Link href="/wallets" className="text-primary-text hover:underline">Add a savings wallet</Link>
              </p>
            )
          )}

          {crossCurrency && targetWallet && selectedWallet && (
            <div className="space-y-2">
              <Label htmlFor="to-amount" className="text-xs font-bold uppercase tracking-widest text-muted-foreground ml-1">Amount received</Label>
              <div className="relative">
                <Input
                  id="to-amount"
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  placeholder="0"
                  {...register('to_amount', { onChange: () => setToAmountEdited(true) })}
                  className="font-mono font-bold pr-14"
                />
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-muted-foreground" aria-hidden="true">
                  {targetWallet.currency}
                </span>
              </div>
              <p className="text-xs text-muted-foreground">
                In {targetWallet.name}. Prefilled at 1 USD = {formatCurrency(rate, 'LBP')}; change it if you got a different rate.
              </p>
            </div>
          )}

          <div className="grid grid-cols-1 min-[400px]:grid-cols-2 gap-4 sm:gap-6">
            <div className="space-y-2">
              <Label htmlFor="amount" className="text-xs font-bold uppercase tracking-widest text-muted-foreground ml-1">Amount</Label>
              <div className="relative group">
                <Input
                  id="amount"
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  placeholder="0.00"
                  aria-invalid={!!errors.amount}
                  {...register('amount')}
                  className="font-mono font-bold pr-14"
                />
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-muted-foreground" aria-hidden="true">
                  {watchCurrency}
                </span>
              </div>
              {errors.amount && <p className="text-xs text-destructive">{errors.amount.message}</p>}
            </div>

            <div className="space-y-2">
              <Label htmlFor="date" className="text-xs font-bold uppercase tracking-widest text-muted-foreground ml-1">Date</Label>
              <Input
                id="date"
                type="date"
                {...register('date')}
              />
              {errors.date && <p className="text-xs text-destructive">{errors.date.message}</p>}
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor={showCustomCategory ? 'customCategoryName' : 'category-trigger'} className="text-xs font-bold uppercase tracking-widest text-muted-foreground ml-1">Category</Label>
            {showCustomCategory ? (
              <div className="flex gap-2">
                <Input
                  id="customCategoryName"
                  placeholder="Enter category name"
                  aria-invalid={!!errors.customCategoryName}
                  {...register('customCategoryName')}
                  className="flex-1"
                  autoFocus
                />
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  onClick={() => setShowCustomCategory(false)}
                  className="shrink-0"
                  aria-label="Cancel custom category"
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
            ) : (
              <Select
                value={watchCategory}
                onValueChange={(value) => setValue('category_id', value, { shouldValidate: true })}
              >
                <SelectTrigger id="category-trigger" className="w-full">
                  <SelectValue placeholder="Select category" />
                </SelectTrigger>
                <SelectContent>
                  {options.map(cat => (
                    <SelectItem key={cat.id} value={cat.id}>{cat.name}</SelectItem>
                  ))}

                  <div className="border-t border-foreground/10 mt-2 pt-2">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className={`w-full justify-start text-xs transition-colors ${hasCustomCategories ? 'text-primary-text hover:bg-primary/10' : 'text-muted-foreground opacity-70'}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (hasCustomCategories) {
                          setShowCustomCategory(true);
                        } else {
                          toast.error(
                            <div className="flex flex-col gap-1">
                              <span className="font-bold text-base">Pro Feature</span>
                              <span>Custom categories are available on the Pro plan.</span>
                              <Link href="/subscription" className="text-primary-text hover:underline text-sm font-semibold">Upgrade now</Link>
                            </div>
                          );
                        }
                      }}
                    >
                      <Plus className="h-4 w-4 mr-2" />
                      Add custom category {!hasCustomCategories && '(Pro)'}
                    </Button>
                  </div>
                </SelectContent>
              </Select>
            )}
            {showCustomCategory && errors.customCategoryName && <p className="text-xs text-destructive">{errors.customCategoryName.message}</p>}
            {errors.category_id && !showCustomCategory && <p className="text-xs text-destructive">{errors.category_id.message}</p>}
          </div>

          <div className="space-y-2">
            <Label htmlFor="note" className="text-xs font-bold uppercase tracking-widest text-muted-foreground ml-1">Note (Optional)</Label>
            <Input
              id="note"
              {...register('note')}
              placeholder="What was this for?"
              aria-invalid={!!errors.note}
            />
            {errors.note && <p className="text-xs text-destructive">{errors.note.message}</p>}
          </div>

          {!editingTransaction && (
            <div className="space-y-3 rounded-xl border border-border/60 p-3">
              <label htmlFor="repeat" className="flex items-center gap-2 text-sm font-medium cursor-pointer">
                <input
                  id="repeat"
                  type="checkbox"
                  className="h-4 w-4 accent-primary"
                  checked={repeat}
                  onChange={(e) => setRepeat(e.target.checked)}
                />
                Repeats monthly
              </label>
              {repeat && (
                <div className="space-y-2">
                  <p className="text-xs text-muted-foreground" data-testid="repeat-hint">
                    Added again on day {Number((watch('date') || localToday()).slice(8, 10))} of every month (the last day in shorter months).
                  </p>
                  <Label htmlFor="repeat_until" className="text-xs font-bold uppercase tracking-widest text-muted-foreground ml-1">Until (Optional)</Label>
                  <Input
                    id="repeat_until"
                    type="date"
                    min={watch('date')}
                    value={repeatUntil}
                    onChange={(e) => setRepeatUntil(e.target.value)}
                  />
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
              {editingTransaction ? 'Discard' : 'Cancel'}
            </Button>
            <Button
              type="submit"
              disabled={isSubmitting}
            >
              {isSubmitting ? 'Saving...' : (editingTransaction ? 'Save Changes' : 'Add Transaction')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

