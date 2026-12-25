import { readFileSync } from 'node:fs';
import { test, expect, type Page } from '@playwright/test';
import { login } from './helpers';

// Step 14: server-fetched pages + Server Actions, no global transaction context.
// add -> list and server totals update without reload -> edit -> CSV export has every row
// -> delete from the dashboard -> totals and list return to the starting point.

const NOTE = `e2e step14 ${Date.now().toString(36)}`;

/** Value element of a stat card on /transactions, found by its title. */
function statValue(page: Page, title: string) {
  return page
    .getByText(title, { exact: true })
    .locator('xpath=ancestor::div[contains(@class,"rounded-2xl")][1]')
    .locator('div.font-mono')
    .first();
}

test('transactions: add, edit, export, delete from dashboard', async ({ page }) => {
  await login(page);

  await page.goto('/transactions');
  const spending = statValue(page, 'Monthly Spending');
  const activity = statValue(page, 'Total Activity');
  await expect(activity).toBeVisible();
  const spendingBefore = (await spending.textContent())!.trim();
  const countBefore = Number((await activity.textContent())!.trim());

  // --- add (type defaults to Spending, date to today)
  await page.getByRole('button', { name: 'Create Transaction' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('New Transaction')).toBeVisible();
  await dialog.locator('#amount').fill('7');
  await dialog.locator('#note').fill(NOTE);
  await dialog.getByRole('button', { name: 'Add Transaction' }).click();
  await expect(page.getByText('Transaction added successfully!')).toBeVisible();

  const row = page.locator('#main-content div.group', { hasText: NOTE });
  await expect(row).toHaveCount(1);
  await expect(row).toContainText('$7');
  // Server-computed props refresh via revalidatePath, without a reload
  await expect(activity).toHaveText(String(countBefore + 1));
  await expect(spending).not.toHaveText(spendingBefore);
  const spendingAfterAdd = (await spending.textContent())!.trim();

  // --- edit
  await row.getByRole('button', { name: 'Edit transaction' }).click();
  await expect(dialog.getByText('Edit Transaction')).toBeVisible();
  await dialog.locator('#amount').fill('12');
  await dialog.getByRole('button', { name: 'Save Changes' }).click();
  await expect(page.getByText('Transaction updated successfully!')).toBeVisible();
  await expect(row).toContainText('$12');
  await expect(spending).not.toHaveText(spendingAfterAdd);

  // --- survives a reload (server data, not local state)
  await page.reload();
  // toHaveCount retries while streamed HTML is still being swapped in; toContainText would not.
  await expect(page.locator('#main-content div.group', { hasText: NOTE })).toHaveCount(1);
  await expect(page.locator('#main-content div.group', { hasText: NOTE })).toContainText('$12');

  // --- CSV export now comes from the server and includes the row
  await page.goto('/settings?tab=data');
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export Data as CSV' }).click();
  const download = await downloadPromise;
  const csv = readFileSync((await download.path())!, 'utf8');
  expect(csv).toContain(NOTE);
  expect(csv).toContain(',12,');

  // --- delete from the dashboard (props + useOptimistic)
  await page.goto('/dashboard');
  const dashRow = page.locator('#main-content div.group', { hasText: NOTE });
  await expect(dashRow).toHaveCount(1);
  await dashRow.hover();
  await dashRow.getByRole('button').last().click();
  await page.getByRole('button', { name: 'Yes, Delete' }).click();
  await expect(page.getByText('Transaction deleted')).toBeVisible();
  await expect(page.locator('#main-content div.group', { hasText: NOTE })).toHaveCount(0);

  await page.reload();
  await expect(page.locator('#main-content div.group', { hasText: NOTE })).toHaveCount(0);

  // --- totals are back where they started
  await page.goto('/transactions');
  await expect(statValue(page, 'Total Activity')).toHaveText(String(countBefore));
  await expect(statValue(page, 'Monthly Spending')).toHaveText(spendingBefore);
  await expect(page.locator('#main-content div.group', { hasText: NOTE })).toHaveCount(0);
});
