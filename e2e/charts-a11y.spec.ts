import { test, expect } from '@playwright/test';
import { login } from './helpers';

// Step 19: dashboard charts expose a text alternative and a real data table.

const NOTE = `e2e step19 ${Date.now().toString(36)}`;

test('dashboard charts have labels, legend values and a data table', async ({ page }) => {
  await login(page);

  // make sure this month has data
  await page.goto('/transactions');
  await page.getByRole('button', { name: 'Create Transaction' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.locator('#amount').fill('9');
  await dialog.locator('#note').fill(NOTE);
  await dialog.getByRole('button', { name: 'Add Transaction' }).click();
  await expect(page.getByText('Transaction added successfully!')).toBeVisible();

  await page.goto('/dashboard');
  const category = page.getByRole('figure', { name: 'Spending by category this month' });
  const trends = page.getByRole('figure', { name: 'Weekly spending and saving' });
  await expect(category).toBeVisible();
  await expect(trends).toBeVisible();

  // text alternative + table exist for assistive tech even while visually hidden
  await expect(category.locator('p.sr-only')).not.toBeEmpty();
  await expect(category.getByRole('table')).toHaveCount(1);
  await expect(trends.getByRole('table')).toHaveCount(1);

  // legend carries names and values (no colour-only identity)
  await expect(category.locator('ul li').first()).toContainText('$');

  // Show data reveals the table to everyone
  const toggle = category.getByRole('button', { name: 'Show data' });
  await toggle.click();
  await expect(category.getByRole('button', { name: 'Hide data' })).toHaveAttribute('aria-expanded', 'true');
  await expect(category.getByRole('table')).toBeVisible();

  // no horizontal overflow at phone width
  await page.setViewportSize({ width: 360, height: 800 });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
  expect(overflow).toBe(false);

  // cleanup
  const row = page.locator('div.group', { hasText: NOTE });
  await row.hover();
  await row.getByRole('button').last().click();
  await page.getByRole('button', { name: 'Yes, Delete' }).click();
  await expect(page.getByText('Transaction deleted')).toBeVisible();
});
