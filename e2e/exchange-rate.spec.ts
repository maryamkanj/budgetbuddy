import { expect } from '@playwright/test';
import { test, createUser, signIn, insert } from './users';
import { adminClient } from './env';

// Your own exchange rate (step 36, 009_user_exchange_rate.sql): it replaces
// the global rate in every conversion; clearing it goes back to the default.

test.use({ timezoneId: 'UTC' });

test('changing the rate changes the dashboard total, and the default comes back', async ({ page }) => {
  const admin = adminClient();
  const user = await createUser();
  await insert('wallets', [
    { user_id: user.id, name: 'Pay', kind: 'salary', currency: 'USD', opening_balance: 100 },
    { user_id: user.id, name: 'Cash LL', kind: 'cash', currency: 'LBP', opening_balance: 950000 },
  ]);
  await signIn(page, user);

  // --- default rate
  await page.goto('/dashboard');
  const total = page.getByTestId('wallets-total');
  await expect(total).toBeVisible();
  const defaultTotal = await total.innerText();
  expect(defaultTotal).not.toBe('$110');
  await expect(page.getByTestId('rate-in-use')).toContainText('default rate');

  // --- own rate: 950,000 LBP / 95,000 = $10, plus $100
  await page.goto('/settings');
  const rateInput = page.locator('#exchange_rate');
  await rateInput.fill('500');
  await page.getByRole('button', { name: 'Save rate' }).click();
  await expect(page.getByText('The rate must be at least 1,000 LBP')).toBeVisible();
  await rateInput.fill('95000');
  await page.getByRole('button', { name: 'Save rate' }).click();
  await expect(page.getByText('Exchange rate saved')).toBeVisible();
  await expect(page.getByTestId('settings-rate-in-use')).toContainText('In use: 95,000 LBP per $1 (your own rate, changed');

  const { data: stored } = await admin.from('users').select('exchange_rate, exchange_rate_updated_at').eq('id', user.id).single();
  expect(Number(stored!.exchange_rate)).toBe(95000);
  expect(stored!.exchange_rate_updated_at).not.toBeNull();

  await page.goto('/dashboard');
  await expect(total).toHaveText('$110');
  await expect(page.getByTestId('rate-in-use')).toContainText('95,000 LBP per $1 · your own, changed');

  // --- back to the default rate
  await page.goto('/settings');
  await page.getByRole('button', { name: 'Use the default rate' }).click();
  await expect(page.getByText('Using the default rate')).toBeVisible();
  await page.goto('/dashboard');
  await expect(total).toHaveText(defaultTotal);
  await expect(page.getByTestId('rate-in-use')).toContainText('default rate');
});

test('the database enforces the range and stamps the change date itself', async () => {
  const admin = adminClient();
  const user = await createUser();
  const read = async () => (await admin.from('users').select('exchange_rate, exchange_rate_updated_at').eq('id', user.id).single()).data!;

  const { error: low } = await admin.from('users').update({ exchange_rate: 5 }).eq('id', user.id);
  expect(low?.code).toBe('23514'); // check_violation
  const { error: high } = await admin.from('users').update({ exchange_rate: 2_000_000 }).eq('id', user.id);
  expect(high?.code).toBe('23514');

  await admin.from('users').update({ exchange_rate: 90000 }).eq('id', user.id);
  const first = await read();
  expect(first.exchange_rate_updated_at).not.toBeNull();

  // a forged date is ignored; an unrelated update keeps the date
  await admin.from('users').update({ exchange_rate_updated_at: '2000-01-01T00:00:00Z' } as never).eq('id', user.id);
  await admin.from('users').update({ name: 'Renamed' }).eq('id', user.id);
  expect((await read()).exchange_rate_updated_at).toBe(first.exchange_rate_updated_at);
});
