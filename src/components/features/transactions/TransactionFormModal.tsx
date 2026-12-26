import { useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { X, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { useFeatureAccess } from '@/providers/SubscriptionProvider';
import Link from 'next/link';
import { Category, CategoryKind } from '@/lib/actions/categoryConstants';
import { kindForType } from '@/lib/utils/category';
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

type Transaction = Database['public']['Tables']['transactions']['Row'];

const transactionSchema = z.object({
  type: z.enum(['Spending', 'Saving']),
  currency: currencySchema,
  amount: amountStringSchema({ message: 'Amount must be a positive number (max 1,000,000,000, 2 decimals)' }),
  date: isoDateSchema,
  category_id: z.string(), // checked in onFormSubmit (empty is valid while typing a new category)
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
}

export type TransactionInput = Pick<Transaction, 'category_id' | 'amount' | 'currency' | 'type' | 'note' | 'date'>;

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
}: TransactionFormModalProps) {
  const { hasCustomCategories } = useFeatureAccess();
  const [showCustomCategory, setShowCustomCategory] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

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
      note: '',
      customCategoryName: '',
    },
  });

  const watchType = watch('type');
  const watchCategory = watch('category_id');
  const kind = kindForType(watchType);
  const options = useMemo(() => categories.filter(c => c.kind === kind), [categories, kind]);

  useEffect(() => {
    if (!isOpen) return;

    if (editingTransaction) {
      reset({
        type: editingTransaction.type as 'Spending' | 'Saving',
        currency: editingTransaction.currency as 'USD' | 'LBP',
        amount: editingTransaction.amount.toString(),
        date: editingTransaction.date,
        category_id: editingTransaction.category_id,
        note: editingTransaction.note || '',
        customCategoryName: '',
      });
      setShowCustomCategory(false);
    } else {
      reset({
        type: 'Spending',
        currency: 'USD',
        amount: '',
        date: localToday(),
        category_id: firstOfKind(categories, 'expense'),
        note: '',
        customCategoryName: '',
      });
      setShowCustomCategory(false);
    }
    // categories is read once on open; later list changes must not reset the form
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingTransaction, isOpen, reset]);

  // Keep the selected category valid for the current type (expense vs saving)
  useEffect(() => {
    if (!isOpen || showCustomCategory) return;
    if (!options.some(c => c.id === watchCategory)) {
      setValue('category_id', options[0]?.id ?? '');
    }
  }, [options, isOpen, watchCategory, showCustomCategory, setValue]);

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

      const transactionData: TransactionInput = {
        category_id: categoryId,
        amount: parseFloat(values.amount),
        currency: values.currency,
        type: values.type,
        note: values.note || null,
        date: values.date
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
                onValueChange={(value: 'Spending' | 'Saving') => {
                  setValue('type', value);
                }}
              >
                <SelectTrigger id="type-trigger" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Spending">Spending</SelectItem>
                  <SelectItem value="Saving">Saving</SelectItem>
                </SelectContent>
              </Select>
              {errors.type && <p className="text-xs text-destructive">{errors.type.message}</p>}
            </div>

            <div className="space-y-2">
              <Label htmlFor="currency-trigger" className="text-xs font-bold uppercase tracking-widest text-muted-foreground ml-1">Currency</Label>
              <Select 
                value={watch('currency')} 
                onValueChange={(value: 'USD' | 'LBP') => setValue('currency', value)}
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
                  {watch('currency')}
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

