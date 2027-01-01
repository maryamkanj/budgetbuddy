import { readFileSync } from 'node:fs';
import { expect, type Page, type Download } from '@playwright/test';
import { adminClient } from './env';
import { test, createUser, signIn, insert, systemCategoryId, count } from './users';

// Server-side plan limits, data export, report exports, paging/search and headers.

const today = new Date().toISOString().slice(0, 10);
const year = today.slice(0, 4);

let food: string;
test.beforeAll(async () => { food = await systemCategoryId('Food'); });

const spending = (userId: string, note: string, date = today, amount = 5) => ({
  user_id: userId, type: 'Spending', category_id: food, amount, currency: 'USD', date, note,
});

async function downloadFrom(page: Page, click: () => Promise<void>): Promise<{ file: Download; text: string }> {
  const waiting = page.waitForEvent('download');
  await click();
  const file = await waiting;
  return { file, text: readFileSync((await file.path())!, 'utf8') };
}

test('plan limits are enforced by the server, including backdated entries', async ({ page }) => {
  const user = await createUser();
  // 199 of 200 used this month, all dated years ago
  await insert('transactions', Array.from({ length: 199 }, (_, i) => spending(user.id, `old ${i}`, '2020-01-15')));
  await insert('salaries', { user_id: user.id, salary_name: 'One', base_salary: 100, currency: 'USD' });
  await signIn(page, user);

  await page.goto('/transactions');
  await page.getByRole('button', { name: 'Create Transaction' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.locator('#amount').fill('1');
  // the 200th arrives from "another tab" after this page was loaded
  await insert('transactions', spending(user.id, 'other tab', '2020-01-15'));
  await dialog.getByRole('button', { name: 'Add Transaction' }).click();
  await expect(page.getByText(/plan limit of 200 transactions per month/)).toBeVisible();
  expect(await count('transactions', user.id)).toBe(200);

  await page.goto('/salaries');
  await page.getByRole('button', { name: 'Add New Salary' }).first().click();
  await dialog.locator('#salary_name').fill('Three');
  await dialog.locator('#base_salary').fill('100');
  await insert('salaries', { user_id: user.id, salary_name: 'Two', base_salary: 100, currency: 'USD' });
  await dialog.getByRole('button', { name: 'Add Salary' }).click();
  await expect(page.getByText(/plan limit of 2 salaries/)).toBeVisible();
  expect(await count('salaries', user.id)).toBe(2);
});

test('data export is complete on a direct visit; report exports and delete actions work', async ({ page }) => {
  const user = await createUser();
  const [salary] = await insert('salaries', { user_id: user.id, salary_name: 'Export Salary', base_salary: 2000, currency: 'USD' });
  await insert('salary_allocations', { salary_id: salary.id, category: 'Housing', percentage: 25, allocated_amount: 500 });
  await insert('goals', { user_id: user.id, title: 'Export Goal', target_amount: 900, target_currency: 'USD', current_amount: 10, deadline: `${year}-12-31` });
  await insert('transactions', [
    { ...spending(user.id, '=1+1', today, 90000), currency: 'LBP' },
    { ...spending(user.id, 'saved', today, 40), type: 'Saving', category_id: await systemCategoryId('Other', 'saving') },
  ]);
  await signIn(page, user);

  // Straight to settings: goals and salaries pages are never visited.
  await page.goto('/settings?tab=data');
  const data = await downloadFrom(page, () => page.getByRole('button', { name: 'Export Data as CSV' }).click());
  expect(data.text).toContain('"Export Goal",900,10,"USD","Active"');
  expect(data.text).toContain('"Export Salary","",2000,"USD"');
  expect(data.text).toContain('"Export Salary","Housing",25,500,"USD"');
  expect(data.text).toContain(`90000,"LBP","Main (LBP)","","","","","'=1+1"`);
  expect(data.text).toContain('40,"USD","Main (USD)","Savings (USD)",40,"USD","","saved"');

  await page.goto('/reports?year=abc');
  await expect(page.getByText(`analytics for ${year}`)).toBeVisible();
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  await expect(page.getByText('Total Income', { exact: true })).toBeVisible(); // income is reported since step 32
  await expect(page.getByText('Export Goal')).toBeVisible();

  // Progress bars show their value: the goal is 10 of 900, so its bar is almost empty.
  const bar = page.getByText('Export Goal').locator('xpath=ancestor::div[.//*[@data-slot="progress"]][1]').locator('[data-slot="progress-indicator"]');
  await expect(bar).toHaveAttribute('style', /translateX\(-98\.\d+%\)/);

  const monthly = await downloadFrom(page, () => page.getByRole('button', { name: 'Monthly Report (CSV)' }).click());
  expect(monthly.text.split('\n')[0]).toBe('Month,Income (USD),Spent (USD),Saved (USD),Net (USD),Savings Rate (%)');
  expect(monthly.text).toMatch(/,40,/);
  const byCategory = await downloadFrom(page, () => page.getByRole('button', { name: 'Category Analysis (CSV)' }).click());
  expect(byCategory.text).toContain('"Food"');
  const pdf = await downloadFrom(page, () => page.getByRole('button', { name: 'Annual Summary (PDF)' }).click());
  expect(pdf.file.suggestedFilename()).toBe(`budgetbuddy-annual-summary-${year}.pdf`);
  expect(pdf.text.startsWith('%PDF')).toBe(true);

  // Deleting a goal and a salary (with its allocations)
  await page.goto('/goals');
  await page.getByRole('button', { name: 'Delete goal Export Goal' }).click();
  await page.getByRole('button', { name: 'Yes, Delete' }).click();
  await expect.poll(() => count('goals', user.id)).toBe(0);

  await page.goto('/salaries');
  await page.getByRole('button', { name: 'Delete salary' }).click();
  await page.getByRole('button', { name: 'Yes, Delete' }).click();
  await expect.poll(() => count('salaries', user.id)).toBe(0);
});

test('older pages load, search and filter work, Free cannot add categories', async ({ page }) => {
  const user = await createUser();
  await insert('transactions', [
    spending(user.id, 'needle in the past', '2020-01-01'),
    ...Array.from({ length: 59 }, (_, i) => spending(user.id, `row ${i}`)),
  ]);
  await signIn(page, user);
  await page.goto('/transactions');

  await expect(page.getByText('needle in the past')).toHaveCount(0); // on the second page
  await page.getByRole('button', { name: 'Load older transactions' }).click();
  await expect(page.getByRole('button', { name: 'Load older transactions' })).toHaveCount(0);
  await expect(page.getByText('needle in the past')).toBeVisible();

  // the search runs on the server: it finds rows that are not loaded yet
  await page.goto('/transactions');
  await page.getByLabel('Search notes').fill('needle');
  await expect(page).toHaveURL(/[?&]q=needle/);
  await expect(page.getByText('needle in the past')).toBeVisible();
  await expect(page.getByTestId('filtered-summary')).toContainText('1 transaction matches');

  // Free plan: the database has no custom category afterwards
  await page.goto('/settings?tab=data');
  await expect(page.getByText('How your data is protected')).toBeVisible();
  const { count: own } = await adminClient().from('categories').select('id', { count: 'exact', head: true }).eq('user_id', user.id);
  expect(own).toBe(0);
});

test('every page renders under the enforced security policy', async ({ page }) => {
  const response = await page.goto('/login');
  const headers = response!.headers();
  expect(headers['content-security-policy']).toContain("frame-ancestors 'none'");
  expect(headers['content-security-policy-report-only']).toBeUndefined();

  const user = await createUser();
  await insert('transactions', spending(user.id, 'chart me'));
  await signIn(page, user);
  for (const path of ['/dashboard', '/transactions', '/wallets', '/goals', '/salaries', '/reports', '/settings', '/subscription', '/privacy-policy']) {
    await page.goto(path);
    await expect(page.getByRole('heading').first()).toBeVisible();
  }
});

test('salary detail page and deleting from the transactions page', async ({ page }) => {
  const user = await createUser();
  const [salary] = await insert('salaries', { user_id: user.id, salary_name: 'Detail Salary', base_salary: 1000, currency: 'USD' });
  await insert('salary_allocations', { salary_id: salary.id, category: 'Housing', percentage: 40, allocated_amount: 400 });
  await insert('transactions', spending(user.id, 'delete me'));
  await signIn(page, user);

  await page.goto(`/salaries/${salary.id}`);
  await expect(page.getByRole('heading', { name: 'Detail Salary' })).toBeVisible();
  await expect(page.getByText('Housing').first()).toBeVisible();
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/salaries\\?salary=${salary.id}`));

  await page.goto(`/salaries/${salary.id}`);
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await page.getByRole('button', { name: 'Yes, Delete' }).click();
  await expect(page).toHaveURL(/\/salaries$/);
  expect(await count('salaries', user.id)).toBe(0);

  await page.goto('/transactions');
  const row = page.locator('#main-content div.group', { hasText: 'delete me' });
  await row.hover();
  await row.getByRole('button', { name: 'Delete transaction' }).click();
  await page.getByRole('button', { name: 'Yes, Delete' }).click();
  await expect(row).toHaveCount(0);
  await expect.poll(() => count('transactions', user.id)).toBe(0);
});
