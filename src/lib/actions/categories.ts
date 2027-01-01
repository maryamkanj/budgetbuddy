'use server'

import { getCurrentUser } from '@/lib/db/auth'
import { createServerSupabase } from '@/lib/db/server';
import { revalidatePath } from 'next/cache';
import { ActionResult, getAuthenticatedUser, mapError } from './actionUtils';
import { parseOrError, uuidSchema, customCategorySchema, customCategoryTypeSchema } from '@/lib/validation';
import { canUseCustomCategories } from '@/lib/config/plans';
import { sortCategories } from '@/lib/utils/category';
import { Category, CategoryKind } from './categoryConstants';

/** System defaults plus the current user's own categories (RLS returns exactly those). */
export async function getCategories(rawKind?: unknown): Promise<Category[]> {
  const supabase = await createServerSupabase();
  const user = await getCurrentUser()
  if (!user) return [];

  let query = supabase.from('categories').select('*');
  if (rawKind !== undefined) {
    const kind = customCategoryTypeSchema.safeParse(rawKind);
    if (!kind.success) return [];
    query = query.eq('kind', kind.data);
  }

  const { data, error } = await query;
  if (error) {
    mapError(error, 'categories:get');
    return [];
  }
  return sortCategories((data as Category[]) ?? []);
}

async function findByName(
  supabase: Awaited<ReturnType<typeof createServerSupabase>>,
  name: string,
  kind: CategoryKind
): Promise<Category | null> {
  const { data } = await supabase.from('categories').select('*').eq('kind', kind);
  const lower = name.toLowerCase();
  const matches = ((data as Category[]) ?? []).filter(c => c.name.toLowerCase() === lower);
  // System default wins over a user category with the same name
  return matches.find(c => c.user_id === null) ?? matches[0] ?? null;
}

export async function addCategory(
  rawName: unknown,
  rawType: unknown = 'allocation'
): Promise<ActionResult<Category>> {
  const parsed = parseOrError(customCategorySchema, { name: rawName, type: rawType });
  if (!parsed.success) return parsed;
  const { name, type: kind } = parsed.data;

  const supabase = await createServerSupabase();
  const { user, tier } = await getAuthenticatedUser();
  if (!user || !tier) return { success: false, error: 'Not authenticated' };

  // Reuse an existing category (system or own) with the same name instead of duplicating
  const existing = await findByName(supabase, name, kind);
  if (existing) return { success: true, data: existing };

  if (!canUseCustomCategories(tier)) {
    return { success: false, error: 'Custom categories are available on the Pro plan.' };
  }

  const { data, error } = await supabase
    .from('categories')
    .insert({ name, kind, user_id: user.id })
    .select()
    .single();

  if (error) {
    if (error.code === '23505') {
      const dup = await findByName(supabase, name, kind);
      if (dup) return { success: true, data: dup };
    }
    return { success: false, error: mapError(error, 'categories:add') };
  }

  revalidatePath('/settings');
  return { success: true, data: data as Category };
}

/** Deletes one of the user's own categories. Blocked while any transaction or allocation (budget) uses it. */
export async function deleteCategory(rawId: unknown): Promise<ActionResult<null>> {
  const parsedId = parseOrError(uuidSchema, rawId);
  if (!parsedId.success) return parsedId;
  const id = parsedId.data;

  const supabase = await createServerSupabase();
  const user = await getCurrentUser()
  if (!user) return { success: false, error: 'Not authenticated' };

  const { data: category, error: fetchError } = await supabase
    .from('categories')
    .select('*')
    .eq('id', id)
    .eq('user_id', user.id)
    .maybeSingle();

  if (fetchError) return { success: false, error: mapError(fetchError, 'categories:delete') };
  if (!category) return { success: false, error: 'Category not found' };

  let inUse = 0;
  if (category.kind === 'allocation') {
    // Allocations store the category name as text, not an id
    const { count, error } = await supabase
      .from('salary_allocations')
      .select('id, salaries!inner(user_id)', { count: 'exact', head: true })
      .eq('salaries.user_id', user.id)
      .ilike('category', category.name.replace(/[\\%_]/g, '\\$&'));
    if (error) return { success: false, error: mapError(error, 'categories:delete') };
    inUse = count ?? 0;
  } else {
    const { count, error } = await supabase
      .from('transactions')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .eq('category_id', id);
    if (error) return { success: false, error: mapError(error, 'categories:delete') };
    inUse = count ?? 0;
  }

  let budgetsUsing = 0;
  if (inUse === 0 && category.kind === 'expense') {
    // Allocations are budgets for a spending category (category_id, 008)
    const { count, error } = await supabase
      .from('salary_allocations')
      .select('id, salaries!inner(user_id)', { count: 'exact', head: true })
      .eq('salaries.user_id', user.id)
      .eq('category_id', id);
    if (error) return { success: false, error: mapError(error, 'categories:delete') };
    budgetsUsing = count ?? 0;
  }
  if (budgetsUsing > 0) {
    return {
      success: false,
      error: `"${category.name}" is used by ${budgetsUsing} salary allocation${budgetsUsing === 1 ? '' : 's'}. Change or delete them first.`,
    };
  }

  if (inUse > 0) {
    const what = category.kind === 'allocation' ? 'allocation' : 'transaction';
    return {
      success: false,
      error: `"${category.name}" is used by ${inUse} ${what}${inUse === 1 ? '' : 's'}. Move or delete them first.`,
    };
  }

  const { error } = await supabase
    .from('categories')
    .delete()
    .eq('id', id)
    .eq('user_id', user.id);

  if (error) {
    // 23503: a transaction was added with this category in the meantime (FK backstop)
    if (error.code === '23503') return { success: false, error: 'This category is in use and cannot be deleted.' };
    return { success: false, error: mapError(error, 'categories:delete') };
  }

  revalidatePath('/settings');
  return { success: true, data: null };
}
