import { expect, type Page } from '@playwright/test';
import { test, createUser, signIn, insert } from './users';
import { adminClient } from './env';

// Goals funded by a wallet (step 33, 007_goal_wallets.sql): a linked goal's
// progress is its wallet's balance. Moving money into the wallet raises it,
// reaching the target marks it Completed, removing money lowers it again.

test.use({ timezoneId: 'UTC' }); // profile and device agree on "today"

const GOAL = 'Trip to Rome';

function goalCard(page: Page) {
  return page.locator('[data-slot="card"]').filter({ has: page.getByText(GOAL, { exact: true }) });
}

async function transfer(page: Page, amount: string) {
  await page.goto('/wallets');
  await page.getByRole('button', { name: 'Transfer' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.locator('#wallet-trigger')).toContainText('Pay · USD');
  await expect(dialog.locator('#to-wallet-trigger')).toContainText('Rainy day · USD');
  await dialog.locator('#amount').fill(amount);
  await dialog.locator('#note').fill(`to goal ${amount}`);
  await dialog.getByRole('button', { name: 'Add Transaction' }).click();
  await expect(page.getByText('Money moved')).toBeVisible();
  await expect(dialog).toBeHidden();
}

test('a goal linked to a wallet follows its balance and completes at the target', async ({ page }) => {
  const admin = adminClient();
  const user = await createUser();
  const [, savings, lbp] = await insert('wallets', [
    { user_id: user.id, name: 'Pay', kind: 'salary', currency: 'USD', opening_balance: 1000 },
    { user_id: user.id, name: 'Rainy day', kind: 'savings', currency: 'USD', opening_balance: 100 },
    { user_id: user.id, name: 'Cash LL', kind: 'cash', currency: 'LBP', opening_balance: 0 },
  ]);
  await signIn(page, user);

  // --- link a new goal to the savings wallet: progress is its balance, read-only
  await page.goto('/goals');
  await page.getByRole('button', { name: 'New Goal' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.locator('#title').fill(GOAL);
  await dialog.locator('#target_amount').fill('500');
  await dialog.locator('#wallet_trigger').click();
  await expect(page.getByRole('option', { name: /Cash LL/ })).toHaveCount(0); // other currency
  await page.getByRole('option', { name: /Rainy day/ }).click();
  await expect(dialog.getByTestId('goal-funding-hint')).toHaveText('Linked to Rainy day: progress follows its balance.');
  await expect(dialog.locator('#current_amount')).toHaveValue('100');
  await expect(dialog.locator('#current_amount')).toHaveAttribute('readonly', '');
  await dialog.getByRole('button', { name: 'Create Goal' }).click();
  await expect(page.getByText('Goal created successfully!')).toBeVisible();

  const card = goalCard(page);
  await expect(card.getByTestId('goal-wallet')).toHaveText('Linked to Rainy day');
  await expect(card).toContainText('$100');
  await expect(card).toContainText('20%');
  await expect(card.getByText('Active', { exact: true })).toBeVisible();

  // --- money moved into the wallet raises the progress
  await transfer(page, '250');
  await page.goto('/goals');
  await expect(card).toContainText('$350');
  await expect(card).toContainText('70%');

  // --- reaching the target marks it Completed (stored by the database)
  await transfer(page, '200');
  await page.goto('/goals');
  await expect(card).toContainText('$550');
  await expect(card.getByText('Completed', { exact: true })).toBeVisible();
  const stored = async () =>
    (await admin.from('goals').select('current_amount, status, wallet_id').eq('user_id', user.id).single()).data;
  expect(await stored()).toEqual({ current_amount: 550, status: 'Completed', wallet_id: savings.id });

  // --- money leaving the wallet lowers it again
  await admin.from('transactions').delete().eq('user_id', user.id).eq('note', 'to goal 200');
  expect(await stored()).toMatchObject({ current_amount: 350, status: 'Active' });
  await page.goto('/goals');
  await expect(card).toContainText('$350');

  // --- the database refuses a wallet in another currency
  const { error } = await admin.from('goals')
    .update({ wallet_id: lbp.id }).eq('user_id', user.id);
  expect(error?.message).toBe('The goal and its wallet must use the same currency');

  // --- back to manual: the progress is the user's own number again
  await page.getByRole('button', { name: `Edit goal ${GOAL}` }).click();
  await dialog.locator('#wallet_trigger').click();
  await page.getByRole('option', { name: 'Manual: I update the progress' }).click();
  await expect(dialog.locator('#current_amount')).not.toHaveAttribute('readonly', '');
  await dialog.locator('#current_amount').fill('40');
  await dialog.getByRole('button', { name: 'Save Changes' }).click();
  await expect(page.getByText('Goal updated successfully!')).toBeVisible();
  await expect(card.getByTestId('goal-wallet')).toHaveCount(0);
  expect(await stored()).toEqual({ current_amount: 40, status: 'Active', wallet_id: null });

  // --- deleting the account still works with a linked goal (007b)
  await admin.from('goals').update({ wallet_id: savings.id }).eq('user_id', user.id);
  expect(await stored()).toMatchObject({ current_amount: 350, wallet_id: savings.id });
  const { error: deleteError } = await admin.auth.admin.deleteUser(user.id);
  expect(deleteError).toBeNull();
});
