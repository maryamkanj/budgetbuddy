import { expect, type Page } from '@playwright/test';
import { test, createUser, signIn, insert } from './users';
import { adminClient } from './env';

// Allocations as budgets (step 34, 008_allocation_budgets.sql): an allocation
// linked to a spending category counts this pay period's spending in that
// category from the salary's wallet. Amber from 80%, red over 100%.

test.use({ timezoneId: 'UTC' }); // profile and device agree on "today"

const today = () => new Date().toISOString().slice(0, 10);

async function systemCategoryId(name: string): Promise<string> {
  const { data, error } = await adminClient()
    .from('categories').select('id').is('user_id', null).eq('kind', 'expense').eq('name', name).single();
  if (error) throw error;
  return data.id;
}

function budget(page: Page, scope: 'details' | 'dashboard') {
  const root = scope === 'dashboard' ? page.getByTestId('dashboard-budgets') : page.getByTestId('allocation-row');
  return root.getByTestId('budget').filter({ hasText: 'Food' });
}

test('a budget goes amber at 80% and red over 100%', async ({ page }) => {
  const admin = adminClient();
  const user = await createUser();
  const [pay] = await insert('wallets', { user_id: user.id, name: 'Pay', kind: 'salary', currency: 'USD', opening_balance: 2000 });
  const [salary] = await insert('salaries', { user_id: user.id, salary_name: 'Job', base_salary: 1000, currency: 'USD', wallet_id: pay.id });
  const food = await systemCategoryId('Food');
  await signIn(page, user);

  // --- add "Food 50%" from the spending categories: a $500 budget
  await page.goto(`/salaries?salary=${salary.id}`);
  await page.locator('#category-trigger').click();
  await expect(page.getByRole('option', { name: 'Savings (plan only)' })).toBeVisible();
  await page.getByRole('option', { name: 'Food', exact: true }).click();
  await page.locator('#percentage').fill('50');
  await page.getByRole('button', { name: 'Add Allocation' }).last().click();
  await expect(page.getByText('Allocation added', { exact: true })).toBeVisible();
  const { data: stored } = await admin.from('salary_allocations').select('category, category_id').eq('salary_id', salary.id).single();
  expect(stored).toEqual({ category: 'Food', category_id: food });

  // --- nothing spent yet
  await page.goto(`/salaries/${salary.id}`);
  await expect(budget(page, 'details').getByTestId('budget-text')).toHaveText('Food: $0 of $500 spent');
  await expect(budget(page, 'details')).toHaveAttribute('data-status', 'ok');

  // --- $400 of food from the salary wallet (plus spending that must not count)
  const other = await systemCategoryId('Transport');
  await insert('transactions', [
    { user_id: user.id, type: 'Spending', amount: 400, currency: 'USD', category_id: food, wallet_id: pay.id, date: today() },
    { user_id: user.id, type: 'Spending', amount: 300, currency: 'USD', category_id: other, wallet_id: pay.id, date: today() },
  ]);
  await page.reload();
  await expect(budget(page, 'details').getByTestId('budget-text')).toHaveText('Food: $400 of $500 spent');
  await expect(budget(page, 'details')).toHaveAttribute('data-status', 'warning');
  await expect(budget(page, 'details')).toContainText('Almost used up · 80%');

  await page.goto('/dashboard');
  await expect(budget(page, 'dashboard').getByTestId('budget-text')).toHaveText('Food: $400 of $500 spent');
  await expect(budget(page, 'dashboard')).toHaveAttribute('data-status', 'warning');

  // --- $150 more: over budget
  await insert('transactions', { user_id: user.id, type: 'Spending', amount: 150, currency: 'USD', category_id: food, wallet_id: pay.id, date: today() });
  await page.reload();
  await expect(budget(page, 'dashboard').getByTestId('budget-text')).toHaveText('Food: $550 of $500 spent');
  await expect(budget(page, 'dashboard')).toHaveAttribute('data-status', 'over');
  await expect(budget(page, 'dashboard')).toContainText('Over budget · 110%');

  await page.goto(`/salaries/${salary.id}`);
  await expect(budget(page, 'details')).toHaveAttribute('data-status', 'over');
});

test('old clients sending only a name are linked, and accounts with budgets can be deleted', async () => {
  const admin = adminClient();
  const user = await createUser();
  const [pay] = await insert('wallets', { user_id: user.id, name: 'Pay', kind: 'salary', currency: 'USD' });
  const [salary] = await insert('salaries', { user_id: user.id, salary_name: 'Job', base_salary: 1000, currency: 'USD', wallet_id: pay.id });
  const [own] = await insert('categories', { user_id: user.id, name: 'Pets', kind: 'expense' });

  await insert('salary_allocations', [
    { salary_id: salary.id, category: 'Transportation', percentage: 10, allocated_amount: 100 },
    { salary_id: salary.id, category: 'Savings', percentage: 20, allocated_amount: 200 },
    { salary_id: salary.id, category: 'ignored', category_id: own.id, percentage: 5, allocated_amount: 50 },
  ]);
  const { data } = await admin.from('salary_allocations').select('category, category_id').eq('salary_id', salary.id).order('percentage');
  expect(data).toEqual([
    { category: 'Pets', category_id: own.id },
    { category: 'Transportation', category_id: await systemCategoryId('Transport') },
    { category: 'Savings', category_id: null },
  ]);

  // an income category is refused
  const { data: income } = await admin.from('categories').select('id').is('user_id', null).eq('kind', 'income').limit(1).single();
  const { error: kindError } = await admin.from('salary_allocations')
    .insert({ salary_id: salary.id, category: 'x', category_id: income!.id, percentage: 1, allocated_amount: 10 });
  expect(kindError?.message).toBe('A budget needs a spending category');

  const { error } = await admin.auth.admin.deleteUser(user.id);
  expect(error).toBeNull();
});
