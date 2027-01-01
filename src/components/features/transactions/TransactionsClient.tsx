'use client';

import { createContext, useContext, useState, useMemo, useEffect, useCallback } from 'react';
import { useSearchParams, useRouter, usePathname } from 'next/navigation';
import { useCategories } from '@/providers/CategoryProvider';
import { useSubscription, useUsageLimits } from '@/providers/SubscriptionProvider';
import { Database } from '@/types/database';
import { toast } from 'sonner';
import { TransactionFormModal, TransactionInput } from '@/components/features/transactions/TransactionFormModal';
import { DeleteConfirmModal } from '@/components/common/DeleteConfirmModal';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { createTransactionAction, updateTransactionAction, deleteTransactionAction } from '@/lib/actions/transactions';
import { createRepeatingTransactionAction } from '@/lib/actions/recurring';
import { monthStartUTC } from '@/lib/utils/date';
import { getTransactionsPageAction, type FilteredSummary, type TransactionCursor } from '@/lib/actions/transactionFetchActions';
import { matchesFilters, type TransactionFilters } from '@/lib/utils/transactionFilters';
import { errorMessage } from '@/lib/utils/errorMessage';
import type { WalletWithBalance } from '@/lib/utils/wallets';

type Transaction = Database['public']['Tables']['transactions']['Row'];

interface TransactionsContextType {
  /** Loaded pages, newest first. */
  transactions: Transaction[];
  /** All wallets with balances (server props: refreshed after every change). */
  wallets: WalletWithBalance[];
  /** Filters from the URL (the server already applied them to the loaded pages) */
  filters: TransactionFilters;
  /** Count and totals of every matching row; null without filters */
  filteredSummary: FilteredSummary | null;
  hasMore: boolean;
  isFetchingMore: boolean;
  fetchMore: () => Promise<void>;
  openAddModal: () => void;
  openEditModal: (t: Transaction) => void;
  openDeleteModal: (id: string) => void;
}

const TransactionsContext = createContext<TransactionsContextType | undefined>(undefined);

export function useTransactionsPage() {
  const context = useContext(TransactionsContext);
  if (!context) throw new Error('useTransactionsPage must be used within TransactionsClient');
  return context;
}

/** Appends rows whose id is not already in the list (keeps the first copy). */
function appendUnique(prev: Transaction[], next: Transaction[]): Transaction[] {
  const seen = new Set(prev.map(t => t.id));
  return [...prev, ...next.filter(t => !seen.has(t.id))];
}

/**
 * Page-level owner of the transaction list. The server page fetches the first
 * page and passes it in; mutations call Server Actions directly and patch the
 * local list with the row the server returns. revalidatePath in those actions
 * refreshes the server-computed props (month totals, count) automatically.
 */
export function TransactionsClient({
  children,
  initialTransactions,
  initialCursor,
  wallets,
  filters,
  filterKey,
  filteredSummary,
}: {
  children: React.ReactNode;
  initialTransactions: Transaction[];
  initialCursor: TransactionCursor;
  wallets: WalletWithBalance[];
  filters: TransactionFilters;
  /** Changes when the filters change: the list restarts from the server's first page */
  filterKey: string;
  filteredSummary: FilteredSummary | null;
}) {
  const [transactions, setTransactions] = useState<Transaction[]>(initialTransactions);
  const [nextCursor, setNextCursor] = useState<TransactionCursor>(initialCursor);
  const [loadedFilterKey, setLoadedFilterKey] = useState(filterKey);
  if (filterKey !== loadedFilterKey) {
    setLoadedFilterKey(filterKey);
    setTransactions(initialTransactions);
    setNextCursor(initialCursor);
  }
  const [isFetchingMore, setIsFetchingMore] = useState(false);
  const { trackUsage } = useSubscription();
  const { categories, addCategory } = useCategories();
  const limits = useUsageLimits();

  const [showModal, setShowModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [transactionToDelete, setTransactionToDelete] = useState<string | null>(null);
  const [editingTransaction, setEditingTransaction] = useState<Transaction | null>(null);

  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    const editId = searchParams.get('edit');
    if (editId && transactions.length > 0) {
      const transaction = transactions.find(t => t.id === editId);
      if (transaction) {
        setEditingTransaction(transaction);
        setShowModal(true);
        const rest = new URLSearchParams(searchParams.toString());
        rest.delete('edit');
        router.replace(rest.size > 0 ? `${pathname}?${rest}` : pathname);
      }
    }
  }, [searchParams, transactions, router, pathname]);

  const openAddModal = useCallback(() => {
    setEditingTransaction(null);
    setShowModal(true);
  }, []);

  const openEditModal = useCallback((t: Transaction) => {
    setEditingTransaction(t);
    setShowModal(true);
  }, []);

  const openDeleteModal = useCallback((id: string) => {
    setTransactionToDelete(id);
    setShowDeleteModal(true);
  }, []);

  const fetchMore = useCallback(async () => {
    if (isFetchingMore || !nextCursor) return;
    setIsFetchingMore(true);
    try {
      const result = await getTransactionsPageAction(nextCursor, filters);
      if (!result.success) throw new Error(result.error);
      setTransactions(prev => appendUnique(prev, result.data.rows));
      setNextCursor(result.data.nextCursor);
    } catch (err) {
      console.error('Error fetching more transactions:', err);
      toast.error('Could not load more transactions');
    } finally {
      setIsFetchingMore(false);
    }
  }, [isFetchingMore, nextCursor, filters]);

  const createTransaction = async ({ repeat, ...data }: TransactionInput) => {
    const result = repeat ? await createRepeatingTransactionAction(data, repeat.until) : await createTransactionAction(data);
    if (!result.success) throw new Error(result.error);
    trackUsage('transactions', 1);
    if (!matchesFilters(result.data, filters)) return;
    // Keep newest-first order (date DESC, id DESC) like the server
    setTransactions(prev => [result.data, ...prev].sort((a, b) =>
      a.date === b.date ? (a.id < b.id ? 1 : -1) : (a.date < b.date ? 1 : -1)));
  };

  const updateTransaction = async (id: string, data: TransactionInput) => {
    const result = await updateTransactionAction(id, data);
    if (!result.success) throw new Error(result.error);
    setTransactions(prev => matchesFilters(result.data, filters)
      ? prev.map(t => (t.id === id ? result.data : t))
      : prev.filter(t => t.id !== id));
  };

  const deleteTransaction = async (id: string) => {
    const previous = transactions;
    // The monthly meter counts rows created this month, so only those free up room.
    const createdThisMonth = (previous.find(t => t.id === id)?.created_at ?? '') >= monthStartUTC();
    setTransactions(prev => prev.filter(t => t.id !== id)); // optimistic
    const result = await deleteTransactionAction(id);
    if (!result.success) {
      setTransactions(previous);
      throw new Error(result.error);
    }
    if (createdThisMonth) trackUsage('transactions', -1);
  };

  const handleSubmit = async (data: TransactionInput) => {
    const toastId = toast.loading(editingTransaction ? 'Updating transaction...' : 'Adding transaction...');
    try {
      if (editingTransaction) {
        await updateTransaction(editingTransaction.id, data);
        toast.success('Transaction updated successfully!', { id: toastId });
      } else {
        if (limits.transactions.current >= limits.transactions.limit) {
          toast.error('Monthly transaction limit reached. Please upgrade to add more.', { id: toastId });
          return;
        }
        await createTransaction(data);
        toast.success('Transaction added successfully!', { id: toastId });
      }
      setShowModal(false);
    } catch (error: unknown) {
      console.error(error);
      const message = errorMessage(error, 'Failed to save');
      toast.error(message, { id: toastId });
    }
  };

  const handleConfirmDelete = async () => {
    if (!transactionToDelete) return;
    setShowDeleteModal(false);
    try {
      await deleteTransaction(transactionToDelete);
      toast.success('Deleted successfully');
    } catch (error: unknown) {
      console.error(error);
      toast.error(errorMessage(error, 'Failed to delete'));
    } finally {
      setTransactionToDelete(null);
    }
  };

  // Preselect the wallet of the most recently entered spending or income
  const lastUsedWalletId = useMemo(() => {
    let latest: Transaction | null = null;
    for (const t of transactions) {
      if (t.type === 'Saving') continue;
      if (!latest || t.created_at > latest.created_at) latest = t;
    }
    return latest?.wallet_id ?? null;
  }, [transactions]);

  const contextValue = useMemo(() => ({
    transactions,
    wallets,
    filters,
    filteredSummary,
    hasMore: nextCursor !== null,
    isFetchingMore,
    fetchMore,
    openAddModal,
    openEditModal,
    openDeleteModal
  }), [transactions, wallets, filters, filteredSummary, nextCursor, isFetchingMore, fetchMore, openAddModal, openEditModal, openDeleteModal]);

  return (
    <TransactionsContext.Provider value={contextValue}>
      {children}
      
      <TransactionFormModal
        isOpen={showModal}
        onClose={() => setShowModal(false)}
        onSubmit={handleSubmit}
        editingTransaction={editingTransaction}
        categories={categories}
        addCategory={addCategory}
        wallets={wallets}
        lastUsedWalletId={lastUsedWalletId}
      />

      <DeleteConfirmModal
        isOpen={showDeleteModal}
        onClose={() => setShowDeleteModal(false)}
        onConfirm={handleConfirmDelete}
        title="Delete Transaction"
        description="Are you sure you want to remove this transaction record?"
      />
    </TransactionsContext.Provider>
  );
}

export function AddTransactionButton() {
  const { openAddModal } = useTransactionsPage();
  return (
    <Button
      onClick={openAddModal}
      className="w-full sm:w-auto bg-gradient-to-br from-primary via-primary/95 to-primary/90 text-white shadow-lg shadow-primary/20 rounded-xl px-8 h-12 font-bold text-sm tracking-tight transition-all hover:translate-y-[-1px] active:translate-y-[0px] hover:shadow-xl hover:shadow-primary/30 flex items-center justify-center gap-2 group"
    >
      <Plus className="h-4 w-4 group-hover:rotate-90 transition-transform duration-300" />
      Create Transaction
    </Button>
  );
}
