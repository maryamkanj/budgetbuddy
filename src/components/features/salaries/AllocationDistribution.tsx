'use client';

import React, { useMemo } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Edit, Trash2 } from 'lucide-react';
import { Database } from '@/types/database';
import { formatCurrency } from '@/lib/utils/financial';
import { roundMoney, sumMoney, toNumber } from '@/lib/utils/money';
import { allocationAmount, allocationOptionValue, budgetCategoryOptions } from '@/lib/utils/allocations';
import { CHART_COLORS, OTHER_COLOR, colorsBySize } from '@/lib/utils/chartPalette';
import { useCategories } from '@/providers/CategoryProvider';

type Salary = Database['public']['Tables']['salaries']['Row'];
type SalaryAllocation = Database['public']['Tables']['salary_allocations']['Row'];

export interface AllocationEditForm {
  category: string;
  /** The spending category (null: plan line such as Savings) */
  category_id: string | null;
  percentage: number;
}

/** Gradient per palette colour (named series first, then "Other"). */
const SEGMENT_COLORS: readonly string[] = [...CHART_COLORS, OTHER_COLOR];

interface AllocationDistributionProps {
  selectedSalary: Salary | null;
  allocations: SalaryAllocation[];
  editingAllocationId: string | null;
  editAllocationForm: AllocationEditForm;
  setEditAllocationForm: React.Dispatch<React.SetStateAction<AllocationEditForm>>;
  setEditingAllocationId: (id: string | null) => void;
  handleEditAllocation: (allocation: SalaryAllocation) => void;
  handleUpdateAllocation: (e: React.FormEvent) => void;
  handleDeleteAllocation: (id: string) => void;
}

export function AllocationDistribution({
  selectedSalary,
  allocations,
  editingAllocationId,
  editAllocationForm,
  setEditAllocationForm,
  setEditingAllocationId,
  handleEditAllocation,
  handleUpdateAllocation,
  handleDeleteAllocation
}: AllocationDistributionProps) {
  const { categories } = useCategories();
  const options = useMemo(() => budgetCategoryOptions(categories), [categories]);

  if (!selectedSalary) return null;

  // Validated palette: the 5 largest allocations get a colour each, the rest share "Other"
  const colorOf = colorsBySize(allocations, a => a.id, a => toNumber(a.percentage));
  const bySize = [...allocations]
    .filter(a => toNumber(a.percentage) > 0)
    .sort((a, b) => toNumber(b.percentage) - toNumber(a.percentage));
  const named = bySize.slice(0, CHART_COLORS.length);
  const rest = bySize.slice(CHART_COLORS.length);
  const segments = [
    ...named.map(a => ({ key: a.id, label: a.category, percentage: toNumber(a.percentage), color: colorOf.get(a.id) ?? OTHER_COLOR })),
    ...(rest.length > 0
      ? [{ key: 'other', label: 'Other', percentage: sumMoney(rest.map(a => toNumber(a.percentage))), color: OTHER_COLOR }]
      : []),
  ];
  const gradientOf = (color: string) => `url(#grad-${SEGMENT_COLORS.indexOf(color)})`;

  const editOptions = (allocation: SalaryAllocation) => {
    const current = allocationOptionValue(allocation);
    return options.some(o => o.value === current)
      ? options
      : [{ value: current, label: allocation.category, categoryId: allocation.category_id }, ...options];
  };

  const totalAllocatedPercentage = sumMoney(allocations.map(alloc => toNumber(alloc.percentage)));
  const remainingPercentage = Math.max(0, sumMoney([100, -totalAllocatedPercentage]));
  const remainingAmount = roundMoney((selectedSalary.base_salary || 0) * remainingPercentage / 100, selectedSalary.currency);
  
  return (
    <div className="flex flex-col h-full gap-8">
      {/* Premium Doughnut Chart Implementation */}
      <div className="relative w-full max-w-64 aspect-square mx-auto flex items-center justify-center group">
        <svg className="w-full h-full transform -rotate-90 select-none" viewBox="0 0 100 100">
          <defs>
            {SEGMENT_COLORS.map((color, i) => (
              <linearGradient key={`grad-${i}`} id={`grad-${i}`} x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor={color} />
                <stop offset="100%" stopColor={`color-mix(in srgb, ${color} 80%, transparent)`} />
              </linearGradient>
            ))}
            <filter id="glow">
              <feGaussianBlur stdDeviation="1.2" result="coloredBlur" />
              <feMerge>
                <feMergeNode in="coloredBlur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* Background Ring */}
          <circle 
            cx="50" cy="50" r="42" 
            fill="none" 
            stroke="var(--card)" 
            strokeWidth="8" 
            className="opacity-20"
          />

          {allocations.length === 0 ? (
            <circle 
              cx="50" cy="50" r="42" 
              fill="none" 
              stroke="var(--border)" 
              strokeWidth="8" 
              strokeDasharray="264" 
              strokeDashoffset="0"
              className="opacity-30"
            />
          ) : (
            segments.map((segment, index) => {
              const percentage = segment.percentage;
              const previousPercentages = sumMoney(segments.slice(0, index).map(s => s.percentage));

              const strokeDasharray = `${(percentage * 264) / 100} 264`;
              const strokeDashoffset = `${-(previousPercentages * 264) / 100}`;
              
              return (
                <circle
                  key={segment.key}
                  cx="50" cy="50" r="42"
                  fill="none"
                  stroke={gradientOf(segment.color)}
                  strokeWidth="8"
                  strokeDasharray={strokeDasharray}
                  strokeDashoffset={strokeDashoffset}
                  strokeLinecap="round"
                  className="transition-all duration-1000 ease-out hover:stroke-[10px] cursor-pointer"
                  style={{ filter: 'url(#glow)' }}
                >
                  <title>{segment.label}: {percentage}%</title>
                </circle>
              );
            })
          )}
          
          {remainingPercentage > 0 && totalAllocatedPercentage > 0 && (
            <circle 
              cx="50" cy="50" r="42" 
              fill="none" 
              stroke="var(--card)" 
              strokeWidth="8" 
              strokeDasharray={`${(remainingPercentage * 264) / 100} 264`} 
              strokeDashoffset={`${-(totalAllocatedPercentage * 264) / 100}`}
              strokeLinecap="round"
              className="opacity-30"
            />
          )}
        </svg>

        {/* Center Label - Piggy Vibe */}
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div className="text-center animate-in fade-in zoom-in duration-700">
            <p className="text-4xl font-black tracking-tighter text-foreground font-mono">
              {totalAllocatedPercentage.toFixed(0)}%
            </p>
            <p className="text-2xs font-bold uppercase tracking-[0.25em] text-primary-text/80">
              Allocated
            </p>
          </div>
        </div>
      </div>
      
      {/* Enhanced Allocation List */}
      <div className="space-y-4 flex-1 sm:overflow-y-auto sm:max-h-96 sm:pr-2 scrollbar-hide">
        {allocations.length === 0 ? (
          <div className="p-8 text-center border-2 border-dashed border-border rounded-2xl bg-foreground/[0.02]">
            <p className="text-sm font-medium text-muted-foreground">No allocations yet.</p>
            <p className="text-xs text-muted-foreground mt-1 italic">Use Add Allocation to split this salary into categories.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3">
            {allocations.map((allocation) => {
              const color = colorOf.get(allocation.id) ?? OTHER_COLOR;
              const percentage = typeof allocation.percentage === 'string' ? parseFloat(allocation.percentage) : Number(allocation.percentage);
              if (isNaN(percentage)) return null;
              
              return (
                <div key={allocation.id} className="relative group overflow-hidden">
                  {editingAllocationId === allocation.id ? (
                    <form onSubmit={handleUpdateAllocation} className="p-4 border border-primary/30 bg-primary/5 rounded-2xl space-y-3 animate-in slide-in-from-bottom-2 duration-300 shadow-lg shadow-black/20">
                      <div className="grid grid-cols-3 gap-2">
                        <Select
                          value={allocationOptionValue(editAllocationForm)}
                          onValueChange={(value) => {
                            const option = editOptions(allocation).find(o => o.value === value);
                            if (option) setEditAllocationForm(prev => ({ ...prev, category: option.label, category_id: option.categoryId }));
                          }}
                        >
                          <SelectTrigger className="h-10 text-xs col-span-2 rounded-xl bg-background/50 border-foreground/10" aria-label="Allocation category">
                            <SelectValue placeholder="Category" />
                          </SelectTrigger>
                          <SelectContent>
                            {editOptions(allocation).map(option => (
                              <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <Input 
                          type="number"
                          value={editAllocationForm.percentage}
                          onChange={(e) => setEditAllocationForm(prev => ({ ...prev, percentage: parseFloat(e.target.value) || 0 }))}
                          className="h-10 text-xs rounded-xl font-mono bg-background/50 border-foreground/10"
                          aria-label="Allocation percentage"
                          step="0.01"
                          placeholder="%"
                        />
                      </div>
                      <div className="flex justify-end gap-2">
                        <Button type="button" variant="ghost" className="h-9 text-xs rounded-lg px-4" onClick={() => setEditingAllocationId(null)}>Cancel</Button>
                        <Button className="h-9 text-xs rounded-lg px-6 font-bold">Update Allocation</Button>
                      </div>
                    </form>
                  ) : (
                    <div className="p-4 bg-foreground/[0.03] rounded-2xl border border-foreground/5 hover:border-primary/20 hover:bg-foreground/[0.06] transition-all duration-300 group shadow-sm">
                      <div className="flex flex-wrap justify-between items-center gap-x-3 gap-y-1 mb-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-2.5 h-2.5 rounded-full shadow-lg" style={{ backgroundColor: color }} />
                          <span className="text-sm font-black tracking-tight break-words min-w-0">{allocation.category}</span>
                        </div>
                        <div className="ml-auto flex flex-wrap items-center justify-end gap-x-3 gap-y-1">
                          <span className="text-xs font-mono font-bold text-muted-foreground/80">
                            {formatCurrency(allocationAmount(selectedSalary.base_salary, allocation.percentage, selectedSalary.currency), selectedSalary.currency as 'USD' | 'LBP')}
                          </span>
                          <div className="flex md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100 transition-opacity duration-300 gap-1">
                            <button type="button" aria-label={`Edit allocation ${allocation.category}`} onClick={() => handleEditAllocation(allocation)} className="flex size-11 md:size-auto items-center justify-center md:p-1.5 rounded-lg bg-foreground/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring text-muted-foreground hover:text-primary-text transition-colors"><Edit className="w-3.5 h-3.5" /></button>
                            <button type="button" aria-label={`Delete allocation ${allocation.category}`} onClick={() => handleDeleteAllocation(allocation.id)} className="flex size-11 md:size-auto items-center justify-center md:p-1.5 rounded-lg bg-foreground/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring text-muted-foreground hover:text-destructive transition-colors"><Trash2 className="w-3.5 h-3.5" /></button>
                          </div>
                        </div>
                      </div>
                      <div className="relative h-2 w-full bg-foreground/5 rounded-full overflow-hidden">
                        <div 
                          className="absolute inset-y-0 left-0 rounded-full transition-all duration-1000 ease-out" 
                          style={{ 
                            width: `${percentage}%`, 
                            backgroundColor: color,
                            boxShadow: `0 0 12px color-mix(in srgb, ${color} 31%, transparent)`
                          }} 
                        />
                      </div>
                      <div className="flex justify-between mt-1 px-0.5">
                        <span className="text-2xs font-bold text-muted-foreground uppercase tracking-widest">Allocation</span>
                        <span className="text-2xs font-black text-primary-text/80">{percentage.toFixed(0)}%</span>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
            
            {remainingPercentage > 0 && (
              <div className="p-5 bg-primary/[0.04] rounded-2xl border border-primary/10 border-dashed group transition-all hover:bg-primary/[0.06]">
                <div className="flex flex-wrap justify-between items-center gap-x-3 gap-y-1 mb-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-2.5 h-2.5 rounded-full bg-primary animate-pulse shadow-glow-primary" />
                    <span className="text-xs font-black text-primary-text uppercase tracking-[0.1em]">Unallocated Balance</span>
                  </div>
                  <span className="text-xs font-mono text-primary-text font-black">
                    {formatCurrency(remainingAmount, selectedSalary.currency as 'USD' | 'LBP')}
                  </span>
                </div>
                <div className="h-2 w-full bg-primary/10 rounded-full overflow-hidden">
                  <div className="bg-primary/40 h-full rounded-full transition-all duration-1000" style={{ width: `${remainingPercentage}%` }} />
                </div>
                <div className="flex justify-between mt-2">
                  <p className="text-2xs text-primary-text/80 font-bold">
                    {remainingPercentage.toFixed(1)}% Available
                  </p>
                  <p className="text-2xs text-primary-text/80 italic">Ready to be allocated</p>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
