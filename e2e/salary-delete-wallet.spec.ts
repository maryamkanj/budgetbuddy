import { expect } from '@playwright/test';
import { test, createUser, signIn, insert, systemCategoryId } from './users';
import { adminClient } from './env';

// Deleting a salary takes its wallet along only when the wallet is empty and
// unused; a wallet with payments stays (money and history). A new salary named
// like an existing wallet is paid into it, and "New wallet" shows the real name.

test.use({ timezoneId: 'UTC' });

const walletExists = async (id: string) =>
  ((await adminClient().from('wallets').select('id').eq('id', id)).data ?? []).length === 1;

test('deleting a salary deletes its wallet only when the wallet is empty', async ({ page }) => {
  const user = await createUser();
  const [emptyWallet, paidWallet] = await insert('wallets', [
    { user_id: user.id, name: 'Empty job', kind: 'salary', currency: 'USD', opening_balance: 0 },
    { user_id: user.id, name: 'Paid job', kind: 'salary', currency: 'USD', opening_balance: 0 },
  ]);
  const [emptySalary, paidSalary] = await insert('salaries', [
    { user_id: user.id, salary_name: 'Empty job', base_salary: 1000, currency: 'USD', wallet_id: emptyWallet.id },
    { user_id: user.id, salary_name: 'Paid job', base_salary: 1000, currency: 'USD', wallet_id: paidWallet.id },
  ]);
  const [payment] = await insert('transactions', {
    user_id: user.id, type: 'Income', category_id: await systemCategoryId('Salary', 'income'), currency: 'USD',
    wallet_id: paidWallet.id, salary_id: paidSalary.id, amount: 500, date: new Date().toISOString().slice(0, 10),
  });
  await signIn(page, user);

  // --- empty wallet: goes with the salary
  await page.goto(`/salaries/${emptySalary.id}`);
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Payments already received stay in its wallet');
  await dialog.getByRole('button', { name: 'Yes, Delete' }).click();
  await expect(page.getByText('Salary deleted, and its empty wallet "Empty job"')).toBeVisible();
  await expect(page).toHaveURL(/\/salaries$/);
  expect(await walletExists(emptyWallet.id)).toBe(false);

  // --- wallet with a payment: stays, and the payment stays as plain income
  await page.goto(`/salaries/${paidSalary.id}`);
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Yes, Delete' }).click();
  await expect(page.getByText('Its wallet "Paid job" keeps its money and history')).toBeVisible();
  expect(await walletExists(paidWallet.id)).toBe(true);
  const { data: kept } = await adminClient().from('transactions').select('salary_id, wallet_id').eq('id', payment.id).single();
  expect(kept).toEqual({ salary_id: null, wallet_id: paidWallet.id });
});

test('"Paid into" reuses the wallet named like the salary and shows the real name of a new one', async ({ page }) => {
  const user = await createUser();
  const [fixed] = await insert('wallets', { user_id: user.id, name: 'fixed', kind: 'salary', currency: 'USD', opening_balance: 0 });
  await signIn(page, user);

  await page.goto('/salaries');
  await page.getByRole('button', { name: 'Add New Salary' }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.locator('#salary_name').fill('Fixed');
  await dialog.locator('#base_salary').fill('1000');
  const trigger = dialog.locator('#paid_into_trigger');
  await expect(trigger).toHaveText('fixed'); // the existing wallet, not a second "fixed"

  await trigger.click();
  await expect(page.getByRole('option', { name: 'New wallet: Fixed 2' })).toBeVisible(); // the name it would really get
  await page.getByRole('option', { name: 'fixed', exact: true }).click();
  await dialog.getByRole('button', { name: 'Add Salary' }).click();
  await expect(page.getByText('Salary created!')).toBeVisible();

  const { data: salary } = await adminClient().from('salaries').select('wallet_id').eq('user_id', user.id).single();
  expect(salary!.wallet_id).toBe(fixed.id);
  const { count } = await adminClient().from('wallets').select('id', { count: 'exact', head: true }).eq('user_id', user.id);
  expect(count).toBe(1);
});
