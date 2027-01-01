import { expect, type Page } from '@playwright/test';
import { test, createUser, signIn } from './users';

// Wallets UI (step 29): create a wallet with a starting balance, pay from it,
// see the balance drop on /wallets and the dashboard, the below-zero warning
// (saving still works), and archived wallets leaving the "Pay from" list.

function walletCard(page: Page, name: string) {
  return page.getByTestId('wallet-card').filter({ has: page.getByRole('heading', { name, exact: true }) });
}

async function addWallet(page: Page, name: string, kind: string, opening: string) {
  await page.getByRole('button', { name: 'Add Wallet' }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.locator('#wallet-name').fill(name);
  await dialog.locator('#wallet-kind').click();
  await page.getByRole('option', { name: kind, exact: true }).click();
  await dialog.locator('#wallet-opening').fill(opening);
  await dialog.getByRole('button', { name: 'Add Wallet' }).click();
  await expect(page.getByText('Wallet added')).toBeVisible();
  await expect(dialog).toBeHidden();
}

async function addSpending(page: Page, amount: string, note: string, expectAfter: string) {
  await page.getByRole('button', { name: 'Create Transaction' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.locator('#wallet-trigger')).toContainText('Pay · USD');
  await dialog.locator('#amount').fill(amount);
  await expect(dialog.getByTestId('balance-after')).toContainText(`Balance after: ${expectAfter}`);
  await dialog.locator('#note').fill(note);
  return dialog;
}

test('wallets: starting balance, pay from a wallet, below-zero warning, archive', async ({ page }) => {
  const user = await createUser();
  await signIn(page, user);

  // --- empty state, then a wallet with a starting balance
  await page.goto('/wallets');
  await expect(page.getByText('No wallets yet')).toBeVisible();
  await addWallet(page, 'Pay', 'Salary', '100');
  await expect(walletCard(page, 'Pay').getByTestId('wallet-balance')).toHaveText('$100');

  // --- spend from it: live "balance after", wallet shown on the row
  await page.goto('/transactions');
  let dialog = await addSpending(page, '30', 'groceries', '$70');
  await expect(dialog.getByTestId('balance-after')).not.toContainText('below zero');
  await dialog.getByRole('button', { name: 'Add Transaction' }).click();
  await expect(page.getByText('Transaction added successfully!')).toBeVisible();
  const row = page.locator('#main-content div.group', { hasText: 'groceries' });
  await expect(row.getByTestId('transaction-wallet')).toHaveText('Wallet: Pay');

  await page.goto('/wallets');
  await expect(walletCard(page, 'Pay').getByTestId('wallet-balance')).toHaveText('$70');
  await page.goto('/dashboard');
  const card = page.getByTestId('dashboard-wallets');
  await expect(card).toContainText('Pay');
  await expect(card.getByTestId('wallets-total')).toHaveText('$70');
  await expect(page.getByText('Set your starting balances')).toBeVisible(); // listed, and done

  // --- going below zero is warned about but allowed
  await page.goto('/transactions');
  dialog = await addSpending(page, '100', 'rent', '-$30');
  await expect(dialog.getByTestId('balance-after')).toContainText('This wallet will go below zero');
  await dialog.getByRole('button', { name: 'Add Transaction' }).click();
  await expect(page.getByText('Transaction added successfully!')).toBeVisible();

  await page.goto('/wallets');
  const pay = walletCard(page, 'Pay');
  await expect(pay.getByTestId('wallet-balance')).toHaveText('-$30');
  await expect(pay).toContainText('Below zero');

  // --- an archived wallet leaves the "Pay from" list
  await addWallet(page, 'Old cash', 'Cash', '5');
  await walletCard(page, 'Old cash').getByRole('button', { name: 'Archive Old cash' }).click();
  await expect(page.getByText('Old cash archived')).toBeVisible();
  await expect(walletCard(page, 'Old cash')).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Archived' })).toContainText('Old cash');

  await page.goto('/transactions');
  await page.getByRole('button', { name: 'Create Transaction' }).click();
  await page.getByRole('dialog').locator('#wallet-trigger').click();
  await expect(page.getByRole('option')).toHaveText(['Pay · USD']);
  await page.keyboard.press('Escape');

  // --- a wallet with transactions cannot be deleted (archive instead)
  await page.goto('/wallets');
  await walletCard(page, 'Pay').getByRole('button', { name: 'Delete Pay' }).click();
  await page.getByRole('button', { name: 'Yes, Delete' }).click();
  await expect(page.getByText('This wallet has transactions. Archive it instead to keep its history.')).toBeVisible();
  await expect(walletCard(page, 'Pay')).toHaveCount(1);
});
