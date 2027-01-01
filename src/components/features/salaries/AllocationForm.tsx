'use client';

import React, { useState, useMemo } from 'react';
import { formatCurrency } from '@/lib/utils/financial';
import { useCategories } from '@/providers/CategoryProvider';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Plus, X } from 'lucide-react';
import { toast } from 'sonner';
import { useFeatureAccess } from '@/providers/SubscriptionProvider';
import Link from 'next/link';
import { Database } from '@/types/database';
import { roundMoney, toNumber } from '@/lib/utils/money';
import { allocationCategorySchema, percentageSchema } from '@/lib/validation';
import { budgetCategoryOptions, remainingPercentage as freePercentage, totalAllocatedPercentage } from '@/lib/utils/allocations';
import { errorMessage } from '@/lib/utils/errorMessage';

type Salary = Database['public']['Tables']['salaries']['Row'];
type SalaryAllocation = Database['public']['Tables']['salary_allocations']['Row'];

interface AllocationFormProps {
  salary: Salary;
  allocations: SalaryAllocation[];
  onAddAllocation: (allocation: Omit<SalaryAllocation, 'id' | 'created_at' | 'salary_id' | 'allocated_amount' | 'user_id'>) => void;
  compact?: boolean;
  maxAmount?: number;
  currentPercentage?: number;
}

export function AllocationForm({
  salary,
  allocations = [],
  onAddAllocation,
  compact = false,
  maxAmount = Infinity,
  currentPercentage = 0
}: AllocationFormProps): React.JSX.Element {
  const { hasCustomCategories } = useFeatureAccess();
  const [showCustomCategory, setShowCustomCategory] = useState(false);
  const [customCategory, setCustomCategory] = useState('');
  const [allocationForm, setAllocationForm] = useState({
    category: '',
    percentage: '',
  });

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errors, setErrors] = useState<{ category?: string; percentage?: string }>({});

  const { categories: allCategories, addCategory } = useCategories();

  // Spending categories (each allocation is a budget for one) plus plan-only lines like Savings
  const options = useMemo(() => budgetCategoryOptions(allCategories), [allCategories]);

  const totalAllocated = totalAllocatedPercentage(allocations);
  const remainingPercentage = Math.min(100, freePercentage(allocations) + toNumber(currentPercentage));
  const currentAllocationPercentage = totalAllocated;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    const chosen = options.find(o => o.value === allocationForm.category);
    const rawCategory = showCustomCategory ? customCategory : (chosen?.label ?? '');
    const percentageResult = percentageSchema.safeParse(parseFloat(allocationForm.percentage));
    const categoryResult = allocationCategorySchema.safeParse(rawCategory);
    const nextErrors: { category?: string; percentage?: string } = {};
    if (!categoryResult.success) nextErrors.category = categoryResult.error.issues[0]?.message ?? 'Choose a category';
    if (!percentageResult.success) nextErrors.percentage = percentageResult.error.issues[0]?.message ?? 'Enter a valid percentage';
    else if (percentageResult.data > remainingPercentage) {
      nextErrors.percentage = `You can only allocate up to ${remainingPercentage.toFixed(2)}% more`;
    }
    setErrors(nextErrors);
    if (nextErrors.category || nextErrors.percentage) return;

    const percentage = parseFloat(allocationForm.percentage);

    const allocatedAmount = roundMoney(((salary.base_salary || 0) * percentage) / 100, salary.currency);
    if (allocatedAmount > maxAmount) {
      toast.error(`Maximum allocation amount is ${formatCurrency(maxAmount, (salary.currency as 'USD' | 'LBP') || 'USD')}`);
      return;
    }

    let finalCategory = rawCategory;
    let finalCategoryId = showCustomCategory ? null : (chosen?.categoryId ?? null);

    // Check for duplicate category
    const existingCategory = allocations.find(alloc =>
      (finalCategoryId !== null && alloc.category_id === finalCategoryId) ||
      alloc.category.toLowerCase().trim() === finalCategory.toLowerCase().trim()
    );
    
    if (existingCategory) {
      setErrors({ category: 'This category is already added' });
      return;
    }

    setIsSubmitting(true);
    if (showCustomCategory && customCategory.trim() && salary?.user_id) {
      if (!hasCustomCategories) {
        toast.error(
          <div className="flex flex-col gap-1">
            <span className="font-bold">Pro Feature</span>
            <span>Custom categories are available on the Pro plan.</span>
            <Link href="/subscription" className="text-primary-text hover:underline text-sm font-semibold">Upgrade now</Link>
          </div>
        );
        setIsSubmitting(false);
        return;
      }

      try {
        const result = await addCategory(customCategory.trim(), 'expense');
        finalCategory = result.name;
        finalCategoryId = result.id;
      } catch (error) {
        console.error('Error saving custom category:', error);
        toast.error(errorMessage(error, 'Failed to save custom category'));
        setIsSubmitting(false);
        return;
      }
    }

    try {
      const allocationData = {
        category: finalCategory,
        category_id: finalCategoryId,
        percentage,
      };

      await onAddAllocation(allocationData);

      setAllocationForm({ category: '', percentage: '' });
      setErrors({});
      setCustomCategory('');
      setShowCustomCategory(false);
    } catch (error) {
      console.error('Error adding allocation:', error);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className={`space-y-4 h-full flex flex-col ${compact ? 'p-0' : 'p-4 md:p-6 border rounded-lg bg-card'}`}>
      {!compact && (
        <h2 className="font-semibold text-lg text-foreground">Add Allocation</h2>
      )}

      <form onSubmit={handleSubmit} className="space-y-4 flex-1 flex flex-col">
        <div className="space-y-2">
          <Label htmlFor={showCustomCategory ? 'customCategory' : 'category-trigger'} className="text-sm font-medium text-muted-foreground">
            Category
          </Label>
          {showCustomCategory ? (
            <div className="flex gap-2">
              <Input
                id="customCategory"
                placeholder="Enter category name"
                value={customCategory}
                onChange={(e) => setCustomCategory(e.target.value)}
                aria-invalid={!!errors.category}
                className="flex-1"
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
              value={allocationForm.category}
              onValueChange={(value) =>
                setAllocationForm(prev => ({
                  ...prev,
                  category: value
                }))
              }
            >
              <SelectTrigger id="category-trigger" className="w-full border-border">
                <SelectValue placeholder="Select a category" />
              </SelectTrigger>
              <SelectContent>
                {options.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                    {option.categoryId === null && <span className="text-muted-foreground"> (plan only)</span>}
                  </SelectItem>
                ))}

                <div className="border-t pt-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className={`w-full justify-start ${hasCustomCategories ? 'text-primary-text hover:bg-primary/10' : 'text-muted-foreground opacity-70'}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (hasCustomCategories) {
                        setShowCustomCategory(true);
                      } else {
                        toast.error(
                          <div className="flex flex-col gap-1">
                            <span className="font-bold">Pro Feature</span>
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
          {errors.category && <p className="text-xs text-destructive">{errors.category}</p>}
        </div>

        <div className="space-y-3">
          <div className="flex flex-wrap justify-between items-center gap-x-2">
            <Label htmlFor="percentage" className="text-sm font-medium text-muted-foreground">
              Percentage
            </Label>
            <span className="text-sm text-primary-text font-medium">
              {remainingPercentage.toFixed(1)}% remaining
            </span>
          </div>

          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Input
                  id="percentage"
                  type="number"
                  min="0.01"
                  max={remainingPercentage}
                  step="0.01"
                  placeholder="0.00"
                  value={allocationForm.percentage}
                  onChange={(e) => {
                    const value = e.target.value;
                    if (value === '' || /^\d*\.?\d*$/.test(value)) {
                      setAllocationForm(prev => ({
                        ...prev,
                        percentage: value
                      }));
                    }
                  }}
                  aria-invalid={!!errors.percentage}
                  className="pr-12 text-lg border-border"
                />
                <span className="absolute right-3 top-1/2 transform -translate-y-1/2 text-muted-foreground font-medium">
                  %
                </span>
              </div>
            </div>

            {errors.percentage && <p className="text-xs text-destructive">{errors.percentage}</p>}

            <div className="space-y-1">
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>Allocated: {currentAllocationPercentage.toFixed(1)}%</span>
                <span>Remaining: {remainingPercentage.toFixed(1)}%</span>
              </div>
              <div className="w-full bg-secondary rounded-full h-2.5">
                <div
                  className="bg-primary h-2.5 rounded-full transition-all duration-300 max-w-full"
                  style={{ width: `${currentAllocationPercentage}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        <Button
          type="submit"
          className="w-full bg-primary hover:bg-primary/90 text-primary-foreground font-medium py-2.5 mt-auto"
          disabled={isSubmitting || (!allocationForm.category && !customCategory) || !allocationForm.percentage}
        >
          {isSubmitting ? 'Adding...' : 'Add Allocation'}
        </Button>
      </form>
    </div>
  );
}