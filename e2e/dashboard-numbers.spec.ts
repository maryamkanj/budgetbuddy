import { expect, type Page } from '@playwright/test';
import { test, createUser, signIn, insert, systemCategoryId } from './users';
import { adminClient } from './env';

// Dashboard and report numbers with income (step 32): income, spending,
// saving, net = income - spending, savings rate = saved / income, average
// daily spending, every salary counted, and spending per wallet in reports.
// A saving is a transfer between wallets and never counts as spending.

test.use({ timezoneId: 'UTC' }); // profile and device agree on "today"

function card(page: Page, title: string) {
  return page.getByText(title, { exact: true }).locator('xpath=ancestor::div[@data-slot="card"][1]');
}

const usd = (n: number) =>
  n.toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: Number.isInteger(n) ? 0 : 2 });

test('income, spending, saving, net, savings rate, daily average and wallets add up', async ({ page }) => {
  const today = new Date().toISOString().slice(0, 10);
  const day = Number(today.slice(8, 10));
  const admin = adminClient();
  const { data: cfg } = await admin.from('system_config').select('value').eq('key', 'exchange_rate_lbp_usd').maybeSingle();
  const rate = Number(cfg?.value) > 0 ? Number(cfg!.value) : 89699.58;
  const { data: salaryCat } = await admin.from('categories').select('id').is('user_id', null).eq('kind', 'income').eq('name', 'Salary').single();

  const user = await createUser();
  const [pay, savings] = await insert('wallets', [
    { user_id: user.id, name: 'Pay', kind: 'salary', currency: 'USD', opening_balance: 0 },
    { user_id: user.id, name: 'Rainy day', kind: 'savings', currency: 'USD', opening_balance: 0 },
  ]);
  const base = { user_id: user.id, currency: 'USD', date: today, wallet_id: pay.id };
  await insert('transactions', [
    { ...base, type: 'Income', category_id: salaryCat!.id, amount: 2000 },
    { ...base, type: 'Spending', category_id: await systemCategoryId('Food'), amount: 500 },
    { ...base, type: 'Spending', category_id: await systemCategoryId('Bills'), amount: 100 },
    { ...base, type: 'Saving', category_id: await systemCategoryId('Other', 'saving'), amount: 420, to_wallet_id: savings.id },
  ]);
  await insert('salaries', [
    { user_id: user.id, salary_name: 'Day job', base_salary: 2000, currency: 'USD' },
    { user_id: user.id, salary_name: 'Side job', base_salary: 45_000_000, currency: 'LBP' },
  ]);
  await signIn(page, user);

  // --- dashboard, this month
  await page.goto('/dashboard');
  await expect(card(page, 'Total Income')).toContainText('$2,000');
  await expect(card(page, 'Total Spending')).toContainText('$600');
  await expect(card(page, 'Total Saving')).toContainText('$420');
  await expect(card(page, 'Total Saving')).toContainText('21.0% OF INCOME');
  await expect(card(page, 'Net Amount')).toContainText('$1,400'); // 2000 - 600; the 420 moved, it was not spent
  await expect(card(page, 'Net Amount')).toContainText('LEFT');
  await expect(page.getByTestId('savings-rate')).toHaveText('21.0%');
  await expect(page.getByTestId('avg-daily-spending')).toHaveText(usd(Math.round((600 / day) * 100) / 100));
  // both salaries, in the profile currency
  const lbpInUsd = Math.round((45_000_000 / rate) * 100) / 100;
  await expect(page.getByTestId('salaries-total')).toHaveText(usd(Math.round((2000 + lbpInUsd) * 100) / 100));
  await expect(page.getByText('2 salaries, in USD')).toBeVisible();

  // --- a period with nothing: no income, no savings rate, no daily spending
  await page.goto('/dashboard?period=last-month');
  await expect(card(page, 'Total Saving')).toContainText('NO INCOME YET');
  await expect(page.getByTestId('savings-rate')).toHaveText('No income yet');
  await expect(page.getByTestId('avg-daily-spending')).toHaveText('$0');

  // --- transactions page uses the same net
  await page.goto('/transactions');
  await expect(card(page, 'Net Position')).toContainText('$1,400');
  await expect(card(page, 'Net Position')).toContainText('LEFT');

  // --- reports: income, savings rate and spending per wallet
  await page.goto('/reports');
  await expect(card(page, 'Total Income')).toContainText('$2,000');
  await expect(card(page, 'Total Spent')).toContainText('$600');
  await expect(card(page, 'Savings Rate')).toContainText('21.0%');
  await expect(card(page, 'Net Difference')).toContainText('$1,400');
  const wallets = page.getByTestId('wallet-spending');
  await expect(wallets).toHaveCount(1); // the transfer target had no spending
  await expect(wallets.first()).toContainText('Pay');
  await expect(wallets.first()).toContainText('$600');
  await expect(page.getByText('21.0% of income saved')).toBeVisible();
});
