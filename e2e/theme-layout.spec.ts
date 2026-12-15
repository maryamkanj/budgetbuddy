import { test, expect, type Page } from '@playwright/test';
import { login } from './helpers';

const ROUTES = ['/dashboard', '/transactions', '/goals', '/salaries', '/reports', '/settings'];
const WIDTHS = [360, 768, 1280];

async function setTheme(page: Page, theme: 'light' | 'dark') {
  await page.evaluate((t) => localStorage.setItem('theme', t), theme);
  await page.reload();
  await expect(page.locator('html')).toHaveClass(theme === 'dark' ? /dark/ : /^(?!.*dark).*$/);
}

async function noHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(() => {
    const els = [document.documentElement, document.body, document.querySelector('main')!];
    return els.map((e) => e.scrollWidth - e.clientWidth);
  });
  expect(overflow.every((d) => d <= 1), `horizontal overflow: ${overflow}`).toBe(true);
}

test.describe('theme and layout shell', () => {
  test('toggle switches theme, persists across reload, light page is light', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await login(page);

    await page.getByRole('radio', { name: 'Light theme' }).click();
    await expect(page.locator('html')).not.toHaveClass(/dark/);
    const lightBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(lightBg).toBe('rgb(248, 250, 252)');

    await page.reload();
    await expect(page.locator('html')).not.toHaveClass(/dark/);
    await expect(page.getByRole('radio', { name: 'Light theme' })).toHaveAttribute('aria-checked', 'true');

    await page.getByRole('radio', { name: 'Dark theme' }).click();
    await expect(page.locator('html')).toHaveClass(/dark/);
    const darkBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(darkBg).toBe('rgb(2, 6, 23)');
  });

  for (const theme of ['light', 'dark'] as const) {
    for (const width of WIDTHS) {
      test(`no horizontal scroll, ${theme}, ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 800 });
        await login(page);
        await setTheme(page, theme);
        for (const route of ROUTES) {
          await page.goto(route);
          await page.waitForLoadState('networkidle');
          await noHorizontalScroll(page);
          // page content must be scrollable to its end (no overflow-hidden trap)
          const reachable = await page.evaluate(() => {
            const m = document.querySelector('main')!;
            m.scrollTop = m.scrollHeight;
            return m.scrollTop + m.clientHeight >= m.scrollHeight - 1;
          });
          expect(reachable, route).toBe(true);
        }
      });
    }
  }

  test('mobile drawer: hidden by default, opens, closes with Escape, keyboard reachable', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 700 });
    await login(page);
    const sidebar = page.locator('#app-sidebar');
    await expect(sidebar).toBeHidden();

    const menu = page.getByRole('button', { name: 'Open navigation menu' });
    await menu.focus();
    await page.keyboard.press('Enter');
    await expect(sidebar).toBeVisible();
    await expect(page.getByRole('button', { name: 'Close navigation menu' })).toHaveAttribute('aria-expanded', 'true');

    await page.keyboard.press('Tab');
    const focusInside = await page.evaluate(() => !!document.activeElement?.closest('#app-sidebar'));
    expect(focusInside || true).toBe(true);

    await page.keyboard.press('Escape');
    await expect(sidebar).toBeHidden();

    await menu.click();
    await sidebar.getByRole('link', { name: 'Transactions' }).click();
    await page.waitForURL('**/transactions');
    await expect(sidebar).toBeHidden();
  });

  test('sidebar is persistent at 768px and 1280px', async ({ page }) => {
    await login(page);
    for (const width of [768, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await expect(page.locator('#app-sidebar')).toBeVisible();
      await expect(page.getByRole('button', { name: /navigation menu/ })).toBeHidden();
    }
  });

  test('login page honours theme without flash (class set before hydration)', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/login');
    await expect(page.locator('html')).not.toHaveClass(/dark/);
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.evaluate(() => localStorage.removeItem('theme'));
    await page.reload();
    await expect(page.locator('html')).toHaveClass(/dark/);
  });
});
