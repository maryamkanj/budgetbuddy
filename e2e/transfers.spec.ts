import { expect, type Page } from '@playwright/test';
import { test, createUser, signIn, insert, systemCategoryId } from './users';
import { adminClient } from './env';

// Transfers (step 31): a saving moves money from one wallet to another.
// Salary wallet -> savings wallet from the Transfer button on /wallets: both
// balances change and the spending total does not. Then USD -> LBP from the
// transaction form with a custom amount received.

test.use({ timezoneId: 'UTC' }); // profile and device agree on "today"

function walletCard(page: Page, name: string) {
  return page.getByTestId('wallet-card').filter({ has: page.getByRole('heading', { name, exact: true }) });
}

function statValue(page: Page, title: string) {
  return page
    .getByText(title, { exact: true })
    .locator('xpath=ancestor::div[contains(@class,"rounded-2xl")][1]')
    .locator('div.font-mono')
    .first();
}

const today = () => new Date().toISOString().slice(0, 10);

test('transfers: salary wallet to savings, then USD to LBP with a custom amount received', async ({ page }) => {
  const user = await createUser();
  const [pay] = await insert('wallets', [
    { user_id: user.id, name: 'Pay', kind: 'salary', currency: 'USD', opening_balance: 1000 },
    { user_id: user.id, name: 'Rainy day', kind: 'savings', currency: 'USD', opening_balance: 0 },
    { user_id: user.id, name: 'Cash LL', kind: 'cash', currency: 'LBP', opening_balance: 0 },
  ]);
  await insert('transactions', {
    user_id: user.id, type: 'Spending', category_id: await systemCategoryId('Food'), amount: 20, currency: 'USD', date: today(), wallet_id: pay.id, note: 'lunch',
  });
  await signIn(page, user);

  // --- spending before any transfer
  await page.goto('/transactions');
  await expect(statValue(page, 'Total Spending')).toHaveText('-$20');

  // --- Transfer on /wallets: from the salary wallet, to the savings wallet by default
  await page.goto('/wallets');
  await expect(walletCard(page, 'Pay').getByTestId('wallet-balance')).toHaveText('$980');
  await page.getByRole('button', { name: 'Transfer' }).click();
  let dialog = page.getByRole('dialog');
  await expect(dialog.locator('#type-trigger')).toContainText('Transfer');
  await expect(dialog.locator('#wallet-trigger')).toContainText('Pay · USD');
  await expect(dialog.locator('#to-wallet-trigger')).toContainText('Rainy day · USD');
  await dialog.locator('#amount').fill('300');
  await expect(dialog.getByTestId('balance-after')).toContainText('Balance after: $680');
  await expect(dialog.locator('#to-amount')).toHaveCount(0); // same currency: nothing to convert
  await dialog.getByRole('button', { name: 'Add Transaction' }).click();
  await expect(page.getByText('Money moved')).toBeVisible();
  await expect(dialog).toBeHidden();

  // both balances change
  await expect(walletCard(page, 'Pay').getByTestId('wallet-balance')).toHaveText('$680');
  await expect(walletCard(page, 'Rainy day').getByTestId('wallet-balance')).toHaveText('$300');

  // the spending total does not; the list shows where the money went
  await page.goto('/transactions');
  await expect(statValue(page, 'Total Spending')).toHaveText('-$20');
  await expect(statValue(page, 'Saved')).toContainText('$300'); // salary -> savings
  const row = page.locator('#main-content div.group', { hasText: 'Pay → Rainy day' });
  await expect(row.getByTestId('transaction-wallet')).toHaveText('Wallet: Pay → Rainy day');
  await expect(row.getByTestId('transfer-received')).toHaveCount(0);

  // --- USD -> LBP: the amount received is prefilled at the app rate and can be changed
  await page.getByRole('button', { name: 'Create Transaction' }).click();
  dialog = page.getByRole('dialog');
  await dialog.locator('#type-trigger').click();
  await page.getByRole('option', { name: 'Transfer' }).click();
  await dialog.locator('#wallet-trigger').click();
  await page.getByRole('option', { name: 'Pay · USD' }).click();
  await dialog.locator('#to-wallet-trigger').click();
  await expect(page.getByRole('option', { name: 'Pay · USD' })).toHaveCount(0); // never the same wallet
  await page.getByRole('option', { name: 'Cash LL · LBP' }).click();
  await dialog.locator('#amount').fill('10');
  await expect(dialog.locator('#to-amount')).not.toHaveValue(''); // prefilled from the rate
  expect(Number(await dialog.locator('#to-amount').inputValue())).toBeGreaterThan(10);
  await dialog.locator('#to-amount').fill('880000');
  await dialog.locator('#amount').fill('10'); // retyping the amount keeps the custom value
  await expect(dialog.locator('#to-amount')).toHaveValue('880000');
  await dialog.locator('#note').fill('change dollars');
  await dialog.getByRole('button', { name: 'Add Transaction' }).click();
  await expect(page.getByText('Transaction added successfully!')).toBeVisible();

  const lbpRow = page.locator('#main-content div.group', { hasText: 'change dollars' });
  await expect(lbpRow.getByTestId('transaction-wallet')).toHaveText('Wallet: Pay → Cash LL');
  await expect(lbpRow.getByTestId('transfer-received')).toHaveText(/→ LBP\s880,000 received/);
  await expect(lbpRow).not.toContainText('+'); // a transfer has no income sign
  await expect(statValue(page, 'Total Spending')).toHaveText('-$20');
  await expect(statValue(page, 'Saved')).toContainText('$300'); // salary -> cash is not saving

  const { data: stored } = await adminClient()
    .from('transactions').select('amount, currency, to_amount, exchange_rate').eq('note', 'change dollars').eq('user_id', user.id).single();
  expect(stored).toEqual({ amount: 10, currency: 'USD', to_amount: 880000, exchange_rate: 88000 });

  await page.goto('/wallets');
  await expect(walletCard(page, 'Pay').getByTestId('wallet-balance')).toHaveText('$670');
  await expect(walletCard(page, 'Cash LL').getByTestId('wallet-balance')).toHaveText(/LBP\s880,000/);
  await expect(walletCard(page, 'Rainy day').getByTestId('wallet-balance')).toHaveText('$300');
});
