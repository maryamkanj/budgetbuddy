'use client';

import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { currencySchema, openingBalanceSchema, walletKindSchema, walletKinds, walletNameSchema } from '@/lib/validation';
import { WALLET_KIND_LABEL, type Wallet } from '@/lib/utils/wallets';
import type { Currency } from '@/lib/utils/money';

const walletFormSchema = z.object({
  name: walletNameSchema,
  kind: walletKindSchema,
  currency: currencySchema,
  opening_balance: z.string().refine(
    (v) => v.trim() === '' || openingBalanceSchema.safeParse(Number(v)).success,
    'Enter an amount (it can be negative, max 2 decimals)'
  ),
});

type WalletFormValues = z.infer<typeof walletFormSchema>;

export interface WalletFormData {
  name: string;
  kind: Wallet['kind'];
  currency: Currency;
  opening_balance: number;
}

interface WalletFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Resolves on success (the parent closes the modal); throws to keep it open. */
  onSubmit: (data: WalletFormData) => Promise<void>;
  editingWallet: Wallet | null;
}

const EMPTY: WalletFormValues = { name: '', kind: 'cash', currency: 'USD', opening_balance: '' };

export function WalletFormModal({ isOpen, onClose, onSubmit, editingWallet }: WalletFormModalProps) {
  const {
    register,
    handleSubmit,
    setValue,
    watch,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<WalletFormValues>({ resolver: zodResolver(walletFormSchema), defaultValues: EMPTY });

  useEffect(() => {
    if (!isOpen) return;
    reset(editingWallet
      ? {
          name: editingWallet.name,
          kind: editingWallet.kind,
          currency: editingWallet.currency,
          opening_balance: String(editingWallet.opening_balance),
        }
      : EMPTY);
  }, [isOpen, editingWallet, reset]);

  const currency = watch('currency');
  const kind = watch('kind');

  const submit = async (values: WalletFormValues) => {
    try {
      await onSubmit({
        name: values.name.trim(),
        kind: values.kind,
        currency: values.currency,
        opening_balance: values.opening_balance.trim() === '' ? 0 : Number(values.opening_balance),
      });
    } catch {
      // The parent already showed the error; the form keeps the user's input.
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{editingWallet ? 'Edit Wallet' : 'New Wallet'}</DialogTitle>
          <DialogDescription className="sr-only">
            Set the wallet&apos;s name, type, currency and starting balance.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit(submit)} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="wallet-name" className="text-xs font-bold uppercase tracking-widest text-muted-foreground ml-1">Name</Label>
            <Input id="wallet-name" placeholder="e.g. Salary, Cash, Savings" aria-invalid={!!errors.name} {...register('name')} />
            {errors.name && <p className="text-xs text-destructive">{errors.name.message}</p>}
          </div>

          <div className="grid grid-cols-1 min-[400px]:grid-cols-2 gap-4 sm:gap-6">
            <div className="space-y-2">
              <Label htmlFor="wallet-kind" className="text-xs font-bold uppercase tracking-widest text-muted-foreground ml-1">Type</Label>
              <Select value={kind} onValueChange={(v: Wallet['kind']) => setValue('kind', v)}>
                <SelectTrigger id="wallet-kind" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {walletKinds.map(k => (
                    <SelectItem key={k} value={k}>{WALLET_KIND_LABEL[k]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="wallet-currency" className="text-xs font-bold uppercase tracking-widest text-muted-foreground ml-1">Currency</Label>
              <Select
                value={currency}
                onValueChange={(v: Currency) => setValue('currency', v)}
                disabled={!!editingWallet}
              >
                <SelectTrigger id="wallet-currency" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="USD">USD</SelectItem>
                  <SelectItem value="LBP">LBP</SelectItem>
                </SelectContent>
              </Select>
              {editingWallet && <p className="text-xs text-muted-foreground">Fixed once the wallet exists.</p>}
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="wallet-opening" className="text-xs font-bold uppercase tracking-widest text-muted-foreground ml-1">Starting balance</Label>
            <div className="relative">
              <Input
                id="wallet-opening"
                type="number"
                inputMode="decimal"
                step="0.01"
                placeholder="0.00"
                aria-invalid={!!errors.opening_balance}
                aria-describedby="wallet-opening-help"
                {...register('opening_balance')}
                className="font-mono font-bold pr-14"
              />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-muted-foreground" aria-hidden="true">
                {currency}
              </span>
            </div>
            <p id="wallet-opening-help" className="text-xs text-muted-foreground">
              What was in it before your first entry in BudgetBuddy.
            </p>
            {errors.opening_balance && <p className="text-xs text-destructive">{errors.opening_balance.message}</p>}
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-4">
            <Button type="button" variant="outline" onClick={onClose} disabled={isSubmitting}>Cancel</Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'Saving...' : editingWallet ? 'Save Changes' : 'Add Wallet'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
