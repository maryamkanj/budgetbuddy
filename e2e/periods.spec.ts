import { expect, type Page } from '@playwright/test';
import { test, createUser, signIn, insert, systemCategoryId } from './users';

// Period switch on the total cards: This month / Last month / This year / All time.
// Three spendings in three periods; each choice must show exactly its own sum.

test.use({ timezoneId: 'UTC' }); // profile and device agree on "today"

function statValue(page: Page, title: string) {
  return page
    .getByText(title, { exact: true })
    .locator('xpath=ancestor::div[contains(@class,"rounded-2xl")][1]')
    .locator('div.font-mono')
    .first();
}

const pad = (n: number) => String(n).padStart(2, '0');

test('totals follow the chosen period on the transactions page and the dashboard', async ({ page }) => {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth(); // 0-based
  const today = `${y}-${pad(m + 1)}-${pad(now.getUTCDate())}`;
  const prev = new Date(Date.UTC(y, m - 1, 15));
  const lastMonth = `${prev.getUTCFullYear()}-${pad(prev.getUTCMonth() + 1)}-15`;
  const longAgo = `${y - 2}-06-15`;
  const monthName = (d: Date) => d.toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }).toUpperCase();

  const user = await createUser();
  const food = await systemCategoryId('Food');
  const spend = (date: string, amount: number) =>
    ({ user_id: user.id, type: 'Spending', category_id: food, amount, currency: 'USD', date, note: `p-${amount}` });
  await insert('transactions', [spend(today, 11), spend(lastMonth, 22), spend(longAgo, 44)]);
  await signIn(page, user);

  const thisYear = prev.getUTCFullYear() === y ? '$33' : '$11';
  const cases: [string, string, string][] = [
    ['This month', '$11', monthName(now)],
    ['Last month', '$22', monthName(prev)],
    ['This year', thisYear, String(y)],
    ['All time', '$77', 'ALL TIME'],
  ];

  await page.goto('/transactions');
  const periods = page.getByRole('navigation', { name: 'Period for the totals' });
  for (const [name, total, label] of cases) {
    await periods.getByRole('link', { name }).click();
    await expect(periods.getByRole('link', { name })).toHaveAttribute('aria-current', 'page');
    await expect(statValue(page, 'Total Spending')).toHaveText(`-${total}`);
    await expect(page.getByText(label, { exact: true }).first()).toBeVisible();
  }

  // the choice lives in the URL: it survives a reload
  await expect(page).toHaveURL(/\/transactions\?period=all$/);
  await page.reload();
  await expect(statValue(page, 'Total Spending')).toHaveText('-$77');

  // dashboard: all-time totals and the category chart include old spending
  await page.goto('/dashboard?period=all');
  await expect(statValue(page, 'Total Spending')).toHaveText('-$77');
  await expect(page.getByText('ALL TIME', { exact: true }).first()).toBeVisible();
  await page.goto('/dashboard?period=last-month');
  await expect(statValue(page, 'Total Spending')).toHaveText('-$22');
  await page.goto('/dashboard?period=nonsense'); // unknown values fall back to this month
  await expect(statValue(page, 'Total Spending')).toHaveText('-$11');
});
