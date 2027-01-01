import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/types/database';
import { budgetPeriodStart, buildBudgets, type Budget, type BudgetAllocation, type BudgetSalary, type SpendingRow } from '@/lib/utils/budgets';

type Client = SupabaseClient<Database>;

const CHUNK = 1000;
const MAX_ROWS = 20000;

/**
 * This pay period's budgets of the user (one per allocation with a spending
 * category), optionally for one salary. RLS applies.
 */
export async function fetchBudgets(supabase: Client, userId: string, today: string, salaryId?: string): Promise<Budget[]> {
  let salariesQuery = supabase
    .from('salaries')
    .select('id, salary_name, base_salary, currency, wallet_id, salary_allocations(id, salary_id, category, category_id, percentage)')
    .eq('user_id', userId)
    .not('wallet_id', 'is', null);
  if (salaryId) salariesQuery = salariesQuery.eq('id', salaryId);
  const { data: salaryRows, error } = await salariesQuery;
  if (error) throw error;

  const salaries: BudgetSalary[] = [];
  const allocations: BudgetAllocation[] = [];
  for (const { salary_allocations, ...s } of salaryRows ?? []) {
    salaries.push(s);
    for (const a of salary_allocations ?? []) if (a.category_id) allocations.push(a);
  }
  if (allocations.length === 0) return [];
  const salaryIds = [...new Set(allocations.map(a => a.salary_id))];

  // Latest payment (not in the future) of each salary
  const { data: payments, error: paymentsError } = await supabase
    .from('transactions')
    .select('salary_id, date')
    .eq('user_id', userId)
    .eq('type', 'Income')
    .in('salary_id', salaryIds)
    .lte('date', today)
    .order('date', { ascending: false })
    .limit(CHUNK);
  if (paymentsError) throw paymentsError;
  const lastPaymentDates = new Map<string, string>();
  for (const p of payments ?? []) if (p.salary_id && !lastPaymentDates.has(p.salary_id)) lastPaymentDates.set(p.salary_id, p.date);

  const walletIds = [...new Set(salaries.filter(s => salaryIds.includes(s.id)).map(s => s.wallet_id as string))];
  const categoryIds = [...new Set(allocations.map(a => a.category_id as string))];
  const from = salaryIds.map(id => budgetPeriodStart(lastPaymentDates.get(id) ?? null, today)).sort()[0];

  const spending: SpendingRow[] = [];
  for (let start = 0; start < MAX_ROWS; start += CHUNK) {
    const { data, error: spendingError } = await supabase
      .from('transactions')
      .select('wallet_id, category_id, date, amount')
      .eq('user_id', userId)
      .eq('type', 'Spending')
      .in('wallet_id', walletIds)
      .in('category_id', categoryIds)
      .gte('date', from)
      .lte('date', today)
      .order('id')
      .range(start, start + CHUNK - 1);
    if (spendingError) throw spendingError;
    spending.push(...(data ?? []));
    if (!data || data.length < CHUNK) break;
  }

  return buildBudgets(salaries, allocations, lastPaymentDates, spending, today);
}
