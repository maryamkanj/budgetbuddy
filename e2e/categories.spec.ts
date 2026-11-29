import { test, expect, type Page } from '@playwright/test';

// Step 12 smoke test: unified categories end to end.
// login -> add transaction with a new custom category -> see it in list and dashboard
// -> deleting the category is blocked while in use -> delete transaction -> delete category -> logout

const CATEGORY = `E2E Gym ${Date.now().toString(36)}`;

async function login(page: Page) {
  const email = process.env.E2E_EMAIL;
  const password = process.env.E2E_PASSWORD;
  if (!email || !password) throw new Error('E2E credentials missing (global setup did not run)');

  await page.goto('/login');
  await page.locator('#email').fill(email);
  await page.locator('#password').fill(password);
  await page.getByRole('button', { name: 'Sign In' }).click();
  await page.waitForURL('**/dashboard', { timeout: 60_000 });
}

async function deleteCategoryInSettings(page: Page) {
  await page.goto('/settings?tab=data');
  await expect(page.getByText('Your Categories')).toBeVisible();
  await page.getByRole('button', { name: `Delete category ${CATEGORY}` }).click();
  await page.getByRole('button', { name: 'Yes, Delete' }).click();
}

test('categories: create, use, block delete while in use, then delete', async ({ page }) => {
  await login(page);

  // --- add a transaction with a brand-new custom category
  await page.goto('/transactions');
  await page.getByRole('button', { name: 'Create Transaction' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('New Transaction')).toBeVisible();

  // Type select switches the category list: Saving shows saving defaults
  const [typeSelect, , categorySelect] = await dialog.getByRole('combobox').all();
  await typeSelect.click();
  await page.getByRole('option', { name: 'Saving' }).click();
  await categorySelect.click();
  await expect(page.getByRole('option', { name: 'Emergency Fund' })).toBeVisible();
  await expect(page.getByRole('option', { name: 'Transport' })).toHaveCount(0);
  await page.keyboard.press('Escape');

  await typeSelect.click();
  await page.getByRole('option', { name: 'Spending' }).click();
  await categorySelect.click();
  await expect(page.getByRole('option', { name: 'Transport' })).toBeVisible();
  await page.getByRole('button', { name: /Add custom category/ }).click();

  await dialog.locator('#customCategoryName').fill(CATEGORY);
  await dialog.locator('#amount').fill('12.34');
  await dialog.locator('#note').fill('e2e step 12');
  await dialog.getByRole('button', { name: 'Add Transaction' }).click();

  await expect(page.getByText('Transaction added successfully!')).toBeVisible();
  const row = page.locator('div.group', { hasText: CATEGORY }).filter({ hasText: 'e2e step 12' });
  await expect(row).toHaveCount(1);

  // --- survives a full reload (comes from the server, not just optimistic state)
  await page.reload();
  await expect(page.locator('div.group', { hasText: CATEGORY })).toHaveCount(1);

  // --- dashboard shows it in recent transactions
  await page.goto('/dashboard');
  await expect(page.getByText(CATEGORY).first()).toBeVisible();

  // --- deleting the category while in use is refused
  await deleteCategoryInSettings(page);
  await expect(page.getByText(/is used by 1 transaction/)).toBeVisible();
  await expect(page.getByRole('button', { name: `Delete category ${CATEGORY}` })).toBeVisible();

  // --- delete the transaction
  await page.goto('/transactions');
  const txRow = page.locator('div.group', { hasText: CATEGORY });
  await txRow.getByRole('button', { name: 'Delete transaction' }).click();
  await page.getByRole('button', { name: 'Yes, Delete' }).click();
  await expect(page.getByText('Deleted successfully')).toBeVisible();
  await expect(page.locator('div.group', { hasText: CATEGORY })).toHaveCount(0);

  // --- now the category can be deleted
  await deleteCategoryInSettings(page);
  await expect(page.getByText(`Deleted "${CATEGORY}"`)).toBeVisible();
  await expect(page.getByRole('button', { name: `Delete category ${CATEGORY}` })).toHaveCount(0);

  // --- logout
  await page.getByRole('button', { name: 'Logout' }).click();
  await page.waitForURL('**/login', { timeout: 30_000 });
});
