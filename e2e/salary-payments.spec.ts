import { expect, type Page } from '@playwright/test';
import { test, createUser, signIn, insert, systemCategoryId } from './users';
import { adminClient } from './env';

// Salary payments (step 30): a salary created with "I already received it" on a
// past date, a second payment with a different amount, a spending from the
// salary's wallet, then "This pay" (received / spent since / left now), the
// payment history with the exact dates, and editing a past payment.

test.use({ timezoneId: 'UTC' }); // profile and device agree on "today"

const pad = (n: number) => String(n).padStart(2, '0');
const isoDaysAgo = (days: number) => {
  const d = new Date(Date.now() - days * 86_400_000);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
};
const shown = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' });

async function recordPayment(page: Page, date: string, amount: string) {
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Record payment' })).toBeVisible();
  await expect(dialog.locator('#payment_date')).toHaveValue(isoDaysAgo(0)); // defaults to today
  await expect(dialog.locator('#payment_date')).toHaveAttribute('max', isoDaysAgo(0)); // no future dates
  await expect(dialog.locator('#payment_amount')).toHaveValue('2000'); // the usual amount
  await dialog.locator('#payment_date').fill(date);
  await dialog.locator('#payment_amount').fill(amount);
  await dialog.getByRole('button', { name: 'Record payment' }).click();
  await expect(page.getByText('Payment recorded')).toBeVisible();
  await expect(dialog).toBeHidden();
}

test('salary payments: already received, record a second one, "This pay" and history', async ({ page }) => {
  const first = isoDaysAgo(10);
  const second = isoDaysAgo(3);
  const user = await createUser();
  await signIn(page, user);

  // --- new salary, already received 10 days ago with a partial amount
  await page.goto('/salaries');
  await page.getByRole('button', { name: 'Add New Salary' }).first().click();
  let dialog = page.getByRole('dialog');
  await dialog.locator('#salary_name').fill('Acme Pay');
  await dialog.locator('#base_salary').fill('2000');
  await expect(dialog.locator('#paid_into_trigger')).toContainText('New wallet: Acme Pay');
  await dialog.locator('#pay_day').fill('25');
  await dialog.getByLabel('I already received it').check();
  await expect(dialog.locator('#first_payment_date')).toHaveValue(isoDaysAgo(0));
  await dialog.locator('#first_payment_date').fill(first);
  await dialog.locator('#first_payment_amount').fill('1800');
  await dialog.getByRole('button', { name: 'Add Salary' }).click();
  await expect(page.getByText('Salary created!')).toBeVisible();
  await expect(dialog).toBeHidden();

  const status = page.getByTestId('salary-pay-status');
  await expect(status.getByTestId('salary-last-paid')).toHaveText(shown(first));
  await expect(status.getByTestId('salary-wallet-balance')).toHaveText('$1,800');

  // --- second payment, different amount (bonus month)
  await status.getByRole('button', { name: 'Record payment' }).click();
  await recordPayment(page, second, '2100');
  await expect(status.getByTestId('salary-last-paid')).toHaveText(shown(second));
  await expect(status.getByTestId('salary-wallet-balance')).toHaveText('$3,900');

  // --- both payments are Income rows in the salary's own wallet
  const admin = adminClient();
  const { data: salary } = await admin.from('salaries').select('id, wallet_id').eq('user_id', user.id).single();
  const { data: wallet } = await admin.from('wallets').select('name, kind').eq('id', salary!.wallet_id).single();
  expect(wallet).toEqual({ name: 'Acme Pay', kind: 'salary' });
  const { data: rows } = await admin
    .from('transactions').select('type, date, amount, salary_id, wallet_id').eq('user_id', user.id).order('date');
  expect(rows).toEqual([
    { type: 'Income', date: first, amount: 1800, salary_id: salary!.id, wallet_id: salary!.wallet_id },
    { type: 'Income', date: second, amount: 2100, salary_id: salary!.id, wallet_id: salary!.wallet_id },
  ]);

  // --- spend from that wallet after the last payday, and once before it (not "since then")
  const food = await systemCategoryId('Food');
  const spend = (date: string, amount: number) =>
    ({ user_id: user.id, type: 'Spending', category_id: food, amount, currency: 'USD', date, wallet_id: salary!.wallet_id });
  await insert('transactions', [spend(isoDaysAgo(1), 400), spend(isoDaysAgo(5), 50)]);

  // --- detail page: "This pay" and the history with the exact dates
  await page.reload();
  await status.getByRole('link', { name: 'Payment history' }).click();
  await expect(page).toHaveURL(new RegExp(`/salaries/${salary!.id}$`));
  const thisPay = page.getByTestId('this-pay');
  await expect(thisPay).toContainText(`Received on ${shown(second)}`);
  await expect(thisPay.getByTestId('this-pay-received')).toHaveText('$2,100');
  await expect(thisPay.getByTestId('this-pay-spent')).toHaveText('$400');
  await expect(thisPay.getByTestId('this-pay-left')).toHaveText('$3,450'); // 1800 + 2100 - 400 - 50
  await expect(thisPay.getByTestId('next-pay')).toContainText('Next pay expected around');

  const history = page.getByTestId('salary-payment');
  await expect(history).toHaveCount(2);
  await expect(history.nth(0).getByTestId('salary-payment-date')).toHaveText(shown(second));
  await expect(history.nth(0).getByTestId('salary-payment-amount')).toHaveText('+$2,100');
  await expect(history.nth(1).getByTestId('salary-payment-date')).toHaveText(shown(first));
  await expect(history.nth(1).getByTestId('salary-payment-amount')).toHaveText('+$1,800');

  // --- correcting a past payment updates the balance; the usual amount stays
  await page.getByRole('button', { name: `Edit payment of ${shown(first)}` }).click();
  dialog = page.getByRole('dialog');
  await expect(dialog.locator('#payment_amount')).toHaveValue('1800');
  await dialog.locator('#payment_amount').fill('1900');
  await dialog.getByRole('button', { name: 'Save payment' }).click();
  await expect(page.getByText('Payment updated')).toBeVisible();
  await expect(history.nth(1).getByTestId('salary-payment-amount')).toHaveText('+$1,900');
  await expect(thisPay.getByTestId('this-pay-left')).toHaveText('$3,550');
  await expect(page.getByText('$2,000').first()).toBeVisible(); // usual amount unchanged

  // --- changing the usual amount never changes past payments
  await admin.from('salaries').update({ base_salary: 2500 }).eq('id', salary!.id);
  const { data: after } = await admin.from('transactions').select('amount').eq('salary_id', salary!.id).order('date');
  expect(after).toEqual([{ amount: 1900 }, { amount: 2100 }]);

  // --- deleting a payment
  await page.getByRole('button', { name: `Delete payment of ${shown(second)}` }).click();
  await page.getByRole('button', { name: 'Yes, Delete' }).click();
  await expect(page.getByText('Payment deleted')).toBeVisible();
  await expect(history).toHaveCount(1);
  await expect(thisPay).toContainText(`Received on ${shown(first)}`);
  await expect(thisPay.getByTestId('this-pay-spent')).toHaveText('$450');
});
