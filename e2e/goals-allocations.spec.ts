import { test, expect, type Page } from '@playwright/test';
import { login } from './helpers';
import { adminClient } from './env';

// Step 13 smoke test: goal status and salary allocation rules end to end.
// Goals: Overdue is computed (never stored), Completed follows the amounts.
// Allocations: amounts derived on the server, 100% cap enforced on the server,
// amounts follow base_salary changes, delete works, delete then re-add works.

const tag = Date.now().toString(36);
const GOAL = `E2E Goal ${tag}`;
const SALARY = `E2E Salary ${tag}`;
const RENT = `E2E Rent ${tag}`;
const FOOD = `E2E Food ${tag}`;

const pad = (n: number) => String(n).padStart(2, '0');
const localDate = (offsetDays: number) => {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

async function dbGoal() {
  // maybeSingle: the row may not exist yet while the optimistic insert is in flight
  const { data, error } = await adminClient().from('goals').select('status').eq('title', GOAL).maybeSingle();
  if (error) throw error;
  return data?.status ?? null;
}

async function dbAllocations() {
  const { data, error } = await adminClient()
    .from('salary_allocations')
    .select('category, percentage, allocated_amount, salaries!inner(salary_name)')
    .eq('salaries.salary_name', SALARY);
  if (error) throw error;
  return Object.fromEntries((data ?? []).map(a => [a.category, Number(a.allocated_amount)]));
}

async function saveGoal(page: Page, fields: { current?: string; deadline?: string }) {
  const dialog = page.getByRole('dialog');
  if (fields.current !== undefined) await dialog.locator('#current_amount').fill(fields.current);
  if (fields.deadline !== undefined) await dialog.locator('#deadline').fill(fields.deadline);
  await dialog.getByRole('button', { name: /Start Stashing|Update Stash/ }).click();
  await expect(dialog).toBeHidden();
}

const goalCard = (page: Page) => page.locator('div.group.relative', { hasText: GOAL });

async function addAllocation(page: Page, category: string, percentage: string, custom: boolean) {
  await page.getByRole('combobox').filter({ hasText: /Select a category|E2E/ }).click();
  if (custom) {
    await page.getByRole('button', { name: /Add custom category/ }).click();
    await page.locator('#customCategory').fill(category);
  } else {
    await page.getByRole('option', { name: category }).click();
  }
  await page.locator('#percentage').fill(percentage);
  await page.getByRole('button', { name: 'Add Allocation' }).last().click();
  await expect(page.getByText('Added', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: `Delete allocation ${category}` })).toHaveCount(1);
}

test('goals: status is derived from amounts and deadline', async ({ page }) => {
  await login(page);
  await page.goto('/goals');
  await page.getByRole('button', { name: 'New Goal' }).click();
  await page.getByRole('dialog').locator('#title').fill(GOAL);
  await page.getByRole('dialog').locator('#target_amount').fill('100');
  await saveGoal(page, { current: '10', deadline: localDate(-1) });

  // past deadline -> shown as Overdue, but stored as Active
  await expect(goalCard(page).getByText('Overdue', { exact: true })).toBeVisible();
  await expect.poll(async () => await dbGoal()).toBe('Active');

  // reaching the target -> Completed (stored by the server)
  await page.getByRole('button', { name: `Edit goal ${GOAL}` }).click();
  await saveGoal(page, { current: '100' });
  await expect(goalCard(page).getByText('Completed', { exact: true })).toBeVisible();
  await expect.poll(async () => await dbGoal()).toBe('Completed');

  // lowering progress and moving the deadline -> back to Active
  await page.getByRole('button', { name: `Edit goal ${GOAL}` }).click();
  await saveGoal(page, { current: '10', deadline: localDate(30) });
  await expect(goalCard(page).getByText('Active', { exact: true })).toBeVisible();
  await expect.poll(async () => await dbGoal()).toBe('Active');

  // deadline today is not overdue
  await page.getByRole('button', { name: `Edit goal ${GOAL}` }).click();
  await saveGoal(page, { deadline: localDate(0) });
  await expect(goalCard(page).getByText('Due today')).toBeVisible();
  await expect(goalCard(page).getByText('Active', { exact: true })).toBeVisible();
});

test('allocations: server-side amounts, 100% cap, recompute and delete', async ({ page }) => {
  await login(page);
  await page.goto('/salaries');
  await page.getByRole('button', { name: 'Add New Salary' }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.locator('#salary_name').fill(SALARY);
  await dialog.locator('#base_salary').fill('2000');
  await dialog.getByRole('button', { name: 'Setup Profile' }).click();
  await expect(page.getByText('Salary created!')).toBeVisible();

  await addAllocation(page, RENT, '60', true);
  await addAllocation(page, FOOD, '40', true);
  await expect.poll(dbAllocations).toEqual({ [RENT]: 1200, [FOOD]: 800 });

  // editing past 100% is refused by the server (the edit form has no client-side check)
  await page.getByRole('button', { name: `Edit allocation ${FOOD}` }).click();
  await page.getByLabel('Allocation percentage').fill('40.01');
  await page.getByRole('button', { name: 'Update Allocation' }).click();
  await expect(page.getByText(/Total allocation cannot exceed 100%/)).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();

  // a valid edit is saved with a recomputed amount
  await page.getByRole('button', { name: `Edit allocation ${FOOD}` }).click();
  await page.getByLabel('Allocation percentage').fill('25');
  await page.getByRole('button', { name: 'Update Allocation' }).click();
  await expect(page.getByText('Allocation updated')).toBeVisible();
  await expect.poll(dbAllocations).toEqual({ [RENT]: 1200, [FOOD]: 500 });

  // changing the base salary recomputes every allocation in the DB
  await page.getByRole('button', { name: 'Edit salary' }).click();
  await page.getByRole('dialog').locator('#base_salary').fill('3000');
  await page.getByRole('dialog').getByRole('button', { name: 'Save Changes' }).click();
  await expect(page.getByText('Salary updated!')).toBeVisible();
  await expect.poll(dbAllocations).toEqual({ [RENT]: 1800, [FOOD]: 750 });

  // delete, survive a reload, then re-add the same category
  await page.getByRole('button', { name: `Delete allocation ${FOOD}` }).click();
  await page.getByRole('button', { name: 'Yes, Delete' }).click();
  await expect(page.getByText('Allocation removed')).toBeVisible();
  await expect.poll(dbAllocations).toEqual({ [RENT]: 1800 });
  await page.reload();
  await expect(page.getByRole('button', { name: `Delete allocation ${FOOD}` })).toHaveCount(0);

  await addAllocation(page, FOOD, '40', false);
  await expect.poll(dbAllocations).toEqual({ [RENT]: 1800, [FOOD]: 1200 });
});
