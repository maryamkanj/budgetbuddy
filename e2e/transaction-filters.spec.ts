import { expect, type Page } from '@playwright/test';
import { test, createUser, signIn, insert, systemCategoryId } from './users';

// Transaction filters (step 35): kept in the URL, applied on the server, with
// the count and totals of every matching row.

test.use({ timezoneId: 'UTC' });

const NOTES = ['pay rent', 'pay lunch', 'cash groceries', 'cash taxi'] as const;

async function expectRows(page: Page, shown: readonly string[]) {
  for (const note of NOTES) {
    await expect(page.getByText(`"${note}"`, { exact: true })).toHaveCount(shown.includes(note) ? 1 : 0);
  }
}

test('filter by wallet and by date: only matching rows show, and the filters survive refresh and Back', async ({ page }) => {
  const user = await createUser();
  const [pay, cash] = await insert('wallets', [
    { user_id: user.id, name: 'Pay', kind: 'salary', currency: 'USD', opening_balance: 1000 },
    { user_id: user.id, name: 'Cash', kind: 'cash', currency: 'USD', opening_balance: 100 },
  ]);
  const food = await systemCategoryId('Food');
  const row = (note: string, wallet: string, date: string, amount: number) =>
    ({ user_id: user.id, type: 'Spending', category_id: food, currency: 'USD', wallet_id: wallet, note, date, amount });
  await insert('transactions', [
    row('pay rent', pay.id, '2026-11-05', 500),
    row('pay lunch', pay.id, '2026-12-10', 20),
    row('cash groceries', cash.id, '2026-11-05', 40),
    row('cash taxi', cash.id, '2026-12-10', 15),
  ]);
  await signIn(page, user);
  await page.goto('/transactions');
  await expectRows(page, NOTES);
  await expect(page.getByTestId('filtered-summary')).toHaveCount(0);

  // --- wallet
  await page.locator('#filter-wallet').click();
  await page.getByRole('option', { name: /^Cash · USD/ }).click();
  await expect(page).toHaveURL(new RegExp(`[?&]wallet=${cash.id}`));
  await expectRows(page, ['cash groceries', 'cash taxi']);
  await expect(page.getByTestId('filtered-summary')).toContainText('2 transactions match · Spent $55');

  // --- date on top of it
  await page.locator('#filter-from').fill('2026-12-01');
  await expect(page).toHaveURL(/[?&]from=2026-12-01/);
  await expectRows(page, ['cash taxi']);
  await expect(page.getByTestId('filtered-summary')).toContainText('1 transaction matches · Spent $15');

  // --- refresh keeps both, Back undoes the date only
  await page.reload();
  await expect(page.locator('#filter-from')).toHaveValue('2026-12-01');
  await expectRows(page, ['cash taxi']);
  await page.goBack();
  await expect(page).not.toHaveURL(/from=/);
  await expectRows(page, ['cash groceries', 'cash taxi']);

  // --- a date range alone (both wallets)
  await page.goto('/transactions?from=2026-11-01&to=2026-11-30');
  await expectRows(page, ['pay rent', 'cash groceries']);
  await expect(page.getByTestId('filtered-summary')).toContainText('2 transactions match · Spent $540');

  // --- clear
  await page.getByRole('button', { name: 'Clear filters' }).first().click();
  await expect(page).toHaveURL(/\/transactions$/);
  await expectRows(page, NOTES);
  await expect(page.getByTestId('filtered-summary')).toHaveCount(0);

  // --- nothing matches: an empty state with a way out
  await page.goto('/transactions?q=nothing-like-this');
  await expect(page.getByText('No transactions found')).toBeVisible();
  await expect(page.getByTestId('filtered-summary')).toContainText('0 transactions match');
});
