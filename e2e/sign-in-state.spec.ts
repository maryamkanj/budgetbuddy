import { expect } from '@playwright/test';
import { test, createUser, signIn } from './users';

test('categories are selectable right after signing in', async ({ page }) => {
  const user = await createUser();
  await signIn(page, user);
  await page.getByRole('link', { name: 'Transactions', exact: true }).first().click();
  await page.waitForURL('**/transactions');
  await page.getByRole('button', { name: /create transaction/i }).first().click();
  await page.locator('#category-trigger').click();
  await expect(page.getByRole('option').first()).toBeVisible();
});
