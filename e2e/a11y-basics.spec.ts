import { test, expect } from '@playwright/test';
import { login } from './helpers';

// Keyboard and screen-reader basics.

test('skip link, modal keyboard flow and accessible names', async ({ page }) => {
  await login(page);

  // skip link is the first tab stop and moves focus to main
  await page.goto('/dashboard');
  await page.waitForLoadState('networkidle'); // Tab too early lands before the app has rendered
  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: 'Skip to main content' });
  await expect(skip).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#main-content')).toBeFocused();

  // every button/link on the main pages has an accessible name
  for (const path of ['/dashboard', '/transactions', '/wallets', '/goals', '/salaries', '/reports', '/settings']) {
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    const unnamed = await page.evaluate(() =>
      Array.from(document.querySelectorAll('button, a[href]'))
        .filter((el) => {
          const e = el as HTMLElement;
          if (e.closest('[aria-hidden="true"]') || e.offsetParent === null) return false;
          const name = (e.getAttribute('aria-label') || e.getAttribute('aria-labelledby') || e.textContent || e.getAttribute('title') || '').trim();
          return name === '' && !e.querySelector('img[alt]:not([alt=""])');
        })
        .map((el) => el.outerHTML.slice(0, 120)),
    );
    expect(unnamed, `unnamed controls on ${path}`).toEqual([]);
  }

  // Escape closes the add-transaction modal, dialog has title + description
  await page.goto('/transactions');
  await page.getByRole('button', { name: 'Create Transaction' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAccessibleName(/transaction/i);
  await expect(dialog).toHaveAccessibleDescription(/.+/);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});
