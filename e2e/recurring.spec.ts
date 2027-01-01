import { expect, type Page } from '@playwright/test';
import { test, createUser, signIn, insert } from './users';
import { adminClient } from './env';

// Repeating transactions (step 37, 010_recurring_transactions.sql): due items
// are created when the user opens the app, dated on their due day, never twice.

test.use({ timezoneId: 'UTC' }); // profile and device agree on "today"

const today = () => new Date().toISOString().slice(0, 10);
/** The 1st of the month `back` months before this one */
function firstOfMonth(back: number): string {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - back, 1)).toISOString().slice(0, 10);
}

/** Runs the daily check again in this tab (it runs once per day per tab). */
async function openAppAgain(page: Page, path: string) {
  await page.evaluate(() => sessionStorage.clear());
  await page.goto(path);
}

async function foodId(): Promise<string> {
  const { data } = await adminClient().from('categories').select('id').is('user_id', null).eq('kind', 'expense').eq('name', 'Food').single();
  return data!.id;
}

test('a monthly rule catches up once, never twice, and can be paused or deleted', async ({ page }) => {
  const admin = adminClient();
  const user = await createUser();
  const [pay] = await insert('wallets', { user_id: user.id, name: 'Pay', kind: 'salary', currency: 'USD', opening_balance: 1000 });
  const [rule] = await insert('recurring_transactions', {
    user_id: user.id, type: 'Spending', wallet_id: pay.id, category_id: await foodId(), amount: 25, currency: 'USD',
    day_of_month: 1, note: 'e2e gym', start_date: firstOfMonth(2), last_created_on: firstOfMonth(2),
  });
  const created = async () =>
    (await admin.from('transactions').select('date, amount, wallet_id').eq('recurring_id', rule.id).order('date')).data;

  // --- opening the app adds last month's and this month's entries, dated on the 1st
  await signIn(page, user);
  await expect(page.getByText('2 repeating transactions added')).toBeVisible();
  expect(await created()).toEqual([
    { date: firstOfMonth(1), amount: 25, wallet_id: pay.id },
    { date: firstOfMonth(0), amount: 25, wallet_id: pay.id },
  ]);
  const stored = async () => (await admin.from('recurring_transactions').select('last_created_on, paused').eq('id', rule.id).single()).data!;
  expect((await stored()).last_created_on).toBe(firstOfMonth(0));

  // --- running again adds nothing, even if last_created_on was not saved (a parallel run)
  await admin.from('recurring_transactions').update({ last_created_on: firstOfMonth(2) }).eq('id', rule.id);
  await openAppAgain(page, '/transactions');
  await expect(page.getByTestId('recurring-list')).toBeVisible();
  await expect.poll(async () => (await stored()).last_created_on).toBe(firstOfMonth(0));
  expect(await created()).toHaveLength(2);
  await expect(page.getByText(/repeating transactions? added/)).toHaveCount(0);

  // --- a new transaction that repeats monthly
  await page.getByRole('button', { name: 'Create Transaction' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.locator('#amount').fill('12');
  await dialog.locator('#note').fill('e2e phone');
  await dialog.locator('#repeat').check();
  await expect(dialog.getByTestId('repeat-hint')).toContainText(`day ${Number(today().slice(8, 10))} of every month`);
  await dialog.getByRole('button', { name: 'Add Transaction' }).click();
  await expect(page.getByText('Transaction added successfully!')).toBeVisible();
  const { data: phoneRule } = await admin.from('recurring_transactions').select('id, day_of_month, start_date, last_created_on, amount')
    .eq('user_id', user.id).eq('note', 'e2e phone').single();
  expect(phoneRule).toMatchObject({ day_of_month: Number(today().slice(8, 10)), start_date: today(), last_created_on: today(), amount: 12 });
  const { data: phoneTx } = await admin.from('transactions').select('recurring_id').eq('user_id', user.id).eq('note', 'e2e phone').single();
  expect(phoneTx!.recurring_id).toBe(phoneRule!.id);

  // --- pause, then delete
  await page.reload();
  const list = page.getByTestId('recurring-list');
  await expect(list.getByTestId('recurring-item')).toHaveCount(2);
  await list.getByRole('button', { name: 'Pause e2e gym' }).click();
  await expect(page.getByText('Repeating transaction paused')).toBeVisible();
  await expect(list.getByTestId('recurring-item').filter({ hasText: 'e2e gym' }).getByTestId('recurring-status')).toHaveText('Paused');
  expect((await stored()).paused).toBe(true);

  await list.getByRole('button', { name: 'Delete e2e phone' }).click();
  await page.getByRole('button', { name: 'Yes, Delete' }).click();
  await expect(page.getByText('Repeating transaction deleted')).toBeVisible();
  await expect(list.getByTestId('recurring-item')).toHaveCount(1);
  const { data: kept } = await admin.from('transactions').select('recurring_id').eq('user_id', user.id).eq('note', 'e2e phone').single();
  expect(kept).toEqual({ recurring_id: null }); // the transaction it made stays
});

test('a salary can be recorded automatically on its pay day', async ({ page }) => {
  const admin = adminClient();
  const user = await createUser();
  const [pay] = await insert('wallets', { user_id: user.id, name: 'Pay', kind: 'salary', currency: 'USD' });
  const payDay = Number(today().slice(8, 10));
  const [salary] = await insert('salaries', { user_id: user.id, salary_name: 'Job', base_salary: 1500, currency: 'USD', wallet_id: pay.id, pay_day: payDay });
  await signIn(page, user);

  await page.goto(`/salaries/${salary.id}`);
  await page.locator('#auto_pay').check();
  await expect(page.getByText('It will be recorded on its pay day')).toBeVisible();

  await openAppAgain(page, `/salaries/${salary.id}`);
  await expect(page.getByText('1 repeating transaction added')).toBeVisible();
  await expect(page.getByTestId('salary-payment')).toHaveCount(1);
  const { data: payments } = await admin.from('transactions').select('date, amount, wallet_id, type')
    .eq('salary_id', salary.id);
  expect(payments).toEqual([{ date: today(), amount: 1500, wallet_id: pay.id, type: 'Income' }]);

  // turning it off removes the rule, the payment stays
  await page.locator('#auto_pay').uncheck();
  await expect(page.getByText('Automatic recording turned off')).toBeVisible();
  const { count } = await admin.from('recurring_transactions').select('id', { count: 'exact', head: true }).eq('user_id', user.id);
  expect(count).toBe(0);
  await expect(page.getByTestId('salary-payment')).toHaveCount(1);
});

test('the run endpoint only answers same-origin requests from a signed-in user', async ({ request, baseURL }) => {
  expect((await request.post('/api/recurring/run', { headers: { origin: 'https://evil.example' } })).status()).toBe(403);
  expect((await request.post('/api/recurring/run')).status()).toBe(403);
  expect((await request.post('/api/recurring/run', { headers: { origin: baseURL! } })).status()).toBe(401);
});
