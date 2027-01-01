import { test, expect } from '@playwright/test';
import { login } from './helpers';

// The server render must match the client's first render on signed-in pages.
test('signed-in pages load without page errors', async ({ page }) => {
  await login(page);

  const errors: string[] = [];
  page.on('pageerror', e => errors.push(`${page.url()} ${e.message.slice(0, 300)}`));

  for (const path of ['/dashboard', '/transactions', '/wallets', '/goals', '/salaries', '/reports', '/subscription', '/settings']) {
    await page.goto(path);
    await page.waitForLoadState('networkidle');
  }

  expect(errors).toEqual([]);
});
