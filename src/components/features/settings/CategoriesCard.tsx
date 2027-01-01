'use client';

import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { DeleteConfirmModal } from '@/components/common/DeleteConfirmModal';
import { useCategories } from '@/providers/CategoryProvider';
import type { Category } from '@/lib/actions/categoryConstants';
import { errorMessage } from '@/lib/utils/errorMessage';

const KIND_LABEL: Record<Category['kind'], string> = {
  expense: 'Spending',
  saving: 'Saving',
  allocation: 'Allocation',
  income: 'Income',
};

/** Lists the user's own categories (system defaults are not deletable). Deleting one that is in use is refused by the server. */
export function CategoriesCard() {
  const { categories, deleteCategory } = useCategories();
  const [toDelete, setToDelete] = useState<Category | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const own = categories.filter(c => c.user_id !== null);

  const handleConfirm = async () => {
    if (!toDelete) return;
    setIsDeleting(true);
    try {
      await deleteCategory(toDelete.id);
      toast.success(`Deleted "${toDelete.name}"`);
    } catch (err) {
      toast.error(errorMessage(err, 'Failed to delete category'));
    } finally {
      setIsDeleting(false);
      setToDelete(null);
    }
  };

  return (
    <div className="p-5 rounded-2xl bg-foreground/5 border border-foreground/5">
      <p className="font-bold text-foreground mb-1.5">Your Categories</p>
      <p className="text-xs sm:text-sm text-muted-foreground mb-5">
        Custom categories you created. A category that is still used by a transaction or allocation cannot be deleted.
      </p>

      {own.length === 0 ? (
        <p className="text-sm text-muted-foreground">You have no custom categories yet.</p>
      ) : (
        <ul className="divide-y divide-foreground/5">
          {own.map(cat => (
            <li key={cat.id} className="flex items-center justify-between gap-3 py-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="truncate text-sm font-medium">{cat.name}</span>
                <Badge variant="outline" className="shrink-0 text-xs">{KIND_LABEL[cat.kind]}</Badge>
              </div>
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Delete category ${cat.name}`}
                onClick={() => setToDelete(cat)}
                className="shrink-0 text-muted-foreground hover:text-destructive"
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </li>
          ))}
        </ul>
      )}

      <DeleteConfirmModal
        isOpen={toDelete !== null}
        onClose={() => setToDelete(null)}
        onConfirm={handleConfirm}
        title="Delete Category"
        description="This removes the category. It is refused if any transaction or allocation still uses it."
        itemName={toDelete?.name}
        isLoading={isDeleting}
      />
    </div>
  );
}
