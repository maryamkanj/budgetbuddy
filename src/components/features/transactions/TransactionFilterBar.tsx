'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Search, X } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useCategories } from '@/providers/CategoryProvider';
import { filtersToQuery, hasFilters, MAX_SEARCH_LENGTH, type TransactionFilters, type TransactionType } from '@/lib/utils/transactionFilters';
import type { WalletWithBalance } from '@/lib/utils/wallets';

const ALL = 'all';
const SEARCH_DELAY_MS = 300;

const TYPE_OPTIONS: { value: TransactionType; label: string }[] = [
  { value: 'Spending', label: 'Spending' },
  { value: 'Income', label: 'Income' },
  { value: 'Saving', label: 'Saving (moves)' },
];

/**
 * Filters kept in the URL: each change navigates (Back undoes it), the search
 * box waits until typing pauses and replaces the entry instead.
 */
export function TransactionFilterBar({ filters, wallets }: { filters: TransactionFilters; wallets: WalletWithBalance[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { categories } = useCategories();

  const categoryOptions = useMemo(
    () => categories
      .filter(c => c.kind === 'expense' || c.kind === 'income')
      .sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name)),
    [categories]
  );

  const go = (next: TransactionFilters, replace = false) => {
    const url = `${pathname}${filtersToQuery(next, searchParams.toString())}`;
    if (replace) router.replace(url, { scroll: false });
    else router.push(url, { scroll: false });
  };
  const set = <K extends keyof TransactionFilters>(key: K, value: TransactionFilters[K] | undefined) =>
    go({ ...filters, [key]: value || undefined });

  // Search text: local while typing, follows the URL when it changes elsewhere (Clear, Back)
  const [search, setSearch] = useState(filters.q ?? '');
  const [urlQ, setUrlQ] = useState(filters.q);
  if (filters.q !== urlQ) {
    setUrlQ(filters.q);
    setSearch(filters.q ?? '');
  }
  const latest = useRef({ filters, go });
  latest.current = { filters, go };
  useEffect(() => {
    const q = search.trim();
    if (q === (latest.current.filters.q ?? '')) return;
    const timer = setTimeout(() => latest.current.go({ ...latest.current.filters, q: q || undefined }, true), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [search]);

  const triggerClass = 'w-full bg-foreground/5 border-border rounded-xl';

  return (
    <div className="space-y-3 bg-card/40 p-3 sm:p-4 rounded-xl border border-border backdrop-blur-xl shadow-sm" role="search" aria-label="Filter transactions">
      <div className="relative group">
        <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground group-focus-within:text-primary-text transition-colors" aria-hidden="true" />
        <Input
          id="filter-q"
          type="search"
          aria-label="Search notes"
          placeholder="Search notes..."
          value={search}
          maxLength={MAX_SEARCH_LENGTH}
          onChange={(e) => setSearch(e.target.value)}
          className="pl-12 bg-transparent h-12 text-base"
        />
      </div>

      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,10rem),1fr))] gap-3">
        <div className="space-y-1">
          <Label htmlFor="filter-from" className="text-xs text-muted-foreground">From</Label>
          <Input id="filter-from" type="date" value={filters.from ?? ''} max={filters.to} onChange={(e) => set('from', e.target.value)} className="bg-foreground/5 rounded-xl" />
        </div>
        <div className="space-y-1">
          <Label htmlFor="filter-to" className="text-xs text-muted-foreground">To</Label>
          <Input id="filter-to" type="date" value={filters.to ?? ''} min={filters.from} onChange={(e) => set('to', e.target.value)} className="bg-foreground/5 rounded-xl" />
        </div>
        <div className="space-y-1">
          <Label htmlFor="filter-type" className="text-xs text-muted-foreground">Type</Label>
          <Select value={filters.type ?? ALL} onValueChange={(v) => set('type', v === ALL ? undefined : (v as TransactionType))}>
            <SelectTrigger id="filter-type" className={triggerClass}><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All types</SelectItem>
              {TYPE_OPTIONS.map(o => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="filter-category" className="text-xs text-muted-foreground">Category</Label>
          <Select value={filters.category ?? ALL} onValueChange={(v) => set('category', v === ALL ? undefined : v)}>
            <SelectTrigger id="filter-category" className={triggerClass}><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All categories</SelectItem>
              {categoryOptions.map(c => (
                <SelectItem key={c.id} value={c.id}>
                  {c.name}{c.kind === 'income' && <span className="text-muted-foreground"> (income)</span>}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="filter-wallet" className="text-xs text-muted-foreground">Wallet</Label>
          <Select value={filters.wallet ?? ALL} onValueChange={(v) => set('wallet', v === ALL ? undefined : v)}>
            <SelectTrigger id="filter-wallet" className={triggerClass}><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All wallets</SelectItem>
              {wallets.map(w => (
                <SelectItem key={w.id} value={w.id}>
                  {w.name} · {w.currency}{w.archived_at !== null && <span className="text-muted-foreground"> (archived)</span>}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {hasFilters(filters) && (
        <div className="flex justify-end">
          <Button type="button" variant="ghost" size="sm" onClick={() => go({})} className="text-primary-text">
            <X className="h-4 w-4 mr-1" aria-hidden="true" />
            Clear filters
          </Button>
        </div>
      )}
    </div>
  );
}
