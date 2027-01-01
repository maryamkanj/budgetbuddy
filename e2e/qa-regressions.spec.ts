import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { expect, type Page } from '@playwright/test';
import { adminClient } from './env';
import { test, createUser, signIn, insert, systemCategoryId, count, type TestUser } from './users';

// Regressions from the pre-release QA pass: dates west of UTC, money totals in
// mixed currencies, form input rules, double submit, 404s, and small-screen UI.
// Two users, each signed in through the UI once (sign-ins are rate limited);
// later tests reuse the session cookies.

const now = new Date();
const thisMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
const lastYear = now.getFullYear() - 1;

let money: TestUser; // fixed rows: mixed-currency totals, dates, reports
let blank: TestUser; // starts with no transactions: forms, 404s, phone layout
const sessions = new Map<string, Awaited<ReturnType<ReturnType<Page['context']>['cookies']>>>();

async function open(page: Page, user: TestUser, path: string) {
  const saved = sessions.get(user.email);
  if (saved) {
    await page.context().addCookies(saved);
  } else {
    await signIn(page, user);
    sessions.set(user.email, await page.context().cookies());
  }
  await page.goto(path);
}

test.beforeAll(async () => {
  money = await createUser();
  blank = await createUser();
  const day = `${thisMonth}-01`;
  await insert('transactions', [
    { user_id: money.id, type: 'Spending', category_id: await systemCategoryId('Food'), amount: 100, currency: 'USD', date: day },
    { user_id: money.id, type: 'Spending', category_id: await systemCategoryId('Bills'), amount: 9_000_000, currency: 'LBP', date: day },
    { user_id: money.id, type: 'Saving', category_id: await systemCategoryId('Other', 'saving'), amount: 50, currency: 'USD', date: day },
    // Far from this month, so it never changes the monthly totals.
    { user_id: money.id, type: 'Spending', category_id: await systemCategoryId('Food'), amount: 5, currency: 'USD', date: `${lastYear}-01-01`, note: 'new year' },
  ]);
  await insert('goals', { user_id: money.id, title: 'Dated goal', target_amount: 100, current_amount: 1, target_currency: 'USD', deadline: `${now.getFullYear() + 1}-03-01` });
  await insert('salaries', [
    { user_id: blank.id, salary_name: 'First job', base_salary: 100, currency: 'USD' },
    { user_id: blank.id, salary_name: 'Second job', base_salary: 200, currency: 'USD' },
  ]);
});

// Card titles only: "Saved" is also a chart legend label
const card = (page: Page, title: string) =>
  page.locator('[data-slot="card-title"]').filter({ hasText: new RegExp(`^\\s*${title}\\s*$`) })
    .locator('xpath=ancestor::div[@data-slot="card"][1]');

test('mixed USD and LBP totals match a hand calculation', async ({ page }) => {
  const { data: cfg } = await adminClient().from('system_config').select('value').eq('key', 'exchange_rate_lbp_usd').maybeSingle();
  const rate = Number(cfg?.value) > 0 ? Number(cfg!.value) : 89699.58;
  await open(page, money, '/dashboard');

  // $100 + LBP 9,000,000 at the stored rate, to the cent (cents are shown).
  const spending = Math.round((100 + Math.round((9_000_000 / rate) * 100) / 100) * 100) / 100;
  const fmt = (n: number) => n.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
  await expect(card(page, 'Total Spending')).toContainText(fmt(spending));
  await expect(card(page, 'Saved')).toContainText('$50'); // no wallets given: default Main -> Savings
  // net = income - spending: no income here, so all of the spending is overspent (the saving is a transfer)
  await expect(card(page, 'Net Amount')).toContainText(fmt(spending));
  await expect(card(page, 'Net Amount')).toContainText('OVERSPENT');
  await expect(card(page, 'Saved')).toContainText('NO INCOME YET');

  await page.goto('/transactions');
  await expect(card(page, 'Total Spending')).toContainText(fmt(spending));
});

test('reports: a category new this month is labelled New', async ({ page }) => {
  await open(page, money, '/reports');
  await expect(card(page, 'Category Trends').getByText('New', { exact: true }).first()).toBeVisible();
});

test('report CSVs and PDF carry the same numbers as the screen', async ({ page }) => {
  const { data: cfg } = await adminClient().from('system_config').select('value').eq('key', 'exchange_rate_lbp_usd').maybeSingle();
  const rate = Number(cfg?.value) > 0 ? Number(cfg!.value) : 89699.58;
  const bills = Math.round((9_000_000 / rate) * 100) / 100;
  const spent = Math.round((100 + bills) * 100) / 100;
  const net = -spent; // income - spending, with no income
  const month = now.toLocaleDateString('en-US', { month: 'short' });
  const read = async (button: string) => {
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: button }).click();
    return readFileSync((await (await download).path())!, 'latin1');
  };

  await open(page, money, '/reports');
  const monthly = await read('Monthly Report (CSV)');
  expect(monthly.split('\n')[0]).toBe('Month,Income (USD),Spent (USD),Saved (USD),Net (USD),Savings Rate (%)');
  expect(monthly.split('\n')).toContain(`"${month}",0,${spent},50,${net},`); // no income: no savings rate

  const categories = await read('Category Analysis (CSV)');
  expect(categories).toContain('"Food",100,0,100,');
  expect(categories).toContain(`"Bills",${bills},0,${bills},`);

  const pdf = await read('Annual Summary (PDF)');
  expect(pdf.startsWith('%PDF')).toBe(true);
  expect(pdf).toContain('Saved: $50');
  expect(pdf).toContain(`Total Spent: ${spent.toLocaleString('en-US', { style: 'currency', currency: 'USD' })}`);
});

test.describe('far from UTC', () => {
  test.use({ timezoneId: 'America/Los_Angeles' });

  test('dates show the stored day, not the day before', async ({ page }) => {
    await open(page, money, '/dashboard');
    await expect(page.getByText(`Mar 1, ${now.getFullYear() + 1}`).first()).toBeVisible(); // goal deadline

    await page.goto('/transactions');
    const weekday = new Date(`${lastYear}-01-01T00:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' });
    await expect(page.getByText(`${weekday}, Jan 1, ${lastYear}`).first()).toBeVisible(); // first(): streamed HTML can briefly hold two copies
  });
});

test('transaction form: bad input is refused, HTML stays text, double click saves once', async ({ page }) => {
  await open(page, blank, '/transactions');
  await page.getByRole('button', { name: 'Create Transaction' }).click();
  const dialog = page.getByRole('dialog');
  const amountError = dialog.getByText(/Amount must be a positive number/);

  for (const bad of ['-5', '0', '1000000001', '1.234']) {
    await dialog.locator('#amount').fill(bad);
    await dialog.getByRole('button', { name: 'Add Transaction' }).click();
    await expect(amountError).toBeVisible();
  }
  await dialog.locator('#amount').fill('3');
  await dialog.locator('#note').fill('x'.repeat(501));
  await dialog.getByRole('button', { name: 'Add Transaction' }).click();
  await expect(dialog.getByText('Note is too long (max 500)')).toBeVisible();
  expect(await count('transactions', blank.id)).toBe(0);

  const note = '<img src=x onerror=alert(1)> 🍕';
  await dialog.locator('#note').fill(note);
  await dialog.getByRole('button', { name: 'Add Transaction' }).dblclick();
  await expect(page.getByText('Transaction added successfully!')).toBeVisible();
  await expect(page.getByText(`"${note}"`)).toBeVisible(); // rendered as text
  await page.waitForTimeout(1500);
  expect(await count('transactions', blank.id)).toBe(1);
});

test('missing pages and unknown settings tabs', async ({ page }) => {
  for (const path of [`/salaries/${randomUUID()}`, '/salaries/not-an-id', '/no-such-page']) {
    await open(page, blank, path);
    await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
  }
  await page.getByRole('link', { name: 'Go to Dashboard' }).click();
  await expect(page).toHaveURL(/\/dashboard/);

  await page.goto('/settings?tab=nonsense');
  await expect(page.getByText('Profile Information')).toBeVisible();
});

test('phone: salary picker closes after a choice; dialogs scroll in landscape', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, blank, '/salaries');
  const picker = page.locator('button[aria-haspopup="true"]');
  await picker.click();
  await page.getByRole('button', { name: 'Second job', exact: true }).click();
  await expect(picker).toHaveAttribute('aria-expanded', 'false');
  await expect(picker).toContainText('Second job');

  await page.setViewportSize({ width: 844, height: 390 });
  await page.goto('/transactions');
  await page.getByRole('button', { name: 'Create Transaction' }).click();
  const dialog = page.getByRole('dialog');
  // Poll: the open animation briefly moves the dialog.
  await expect.poll(async () => (await dialog.boundingBox())!.y).toBeGreaterThanOrEqual(0);
  const box = (await dialog.boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(390);
  const submit = dialog.getByRole('button', { name: 'Add Transaction' });
  await submit.scrollIntoViewIfNeeded();
  await expect(submit).toBeInViewport();
});

test('landscape phone: every sidebar link can be reached', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await open(page, blank, '/dashboard');
  const last = page.locator('#app-sidebar').getByRole('link', { name: 'Account' });
  await last.scrollIntoViewIfNeeded();
  await expect(last).toBeInViewport();
});

test('offline save fails with a message and keeps the form; it saves once back online', async ({ page }) => {
  await open(page, blank, '/transactions');
  const before = await count('transactions', blank.id);
  await page.getByRole('button', { name: 'Create Transaction' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.locator('#amount').fill('2');
  await dialog.locator('#note').fill('offline try');

  await page.context().setOffline(true);
  await dialog.getByRole('button', { name: 'Add Transaction' }).click();
  await expect(page.getByText('Could not reach the server. Check your connection and try again.')).toBeVisible();
  await expect(dialog.locator('#note')).toHaveValue('offline try');
  expect(await count('transactions', blank.id)).toBe(before);

  await page.context().setOffline(false);
  await dialog.getByRole('button', { name: 'Add Transaction' }).click();
  await expect(page.getByText('Transaction added successfully!')).toBeVisible();
  expect(await count('transactions', blank.id)).toBe(before + 1);
});

test('two tabs: deleting a row already deleted in the other tab does not break the page', async ({ page }) => {
  const [row] = await insert('transactions', { user_id: blank.id, type: 'Spending', category_id: await systemCategoryId('Food'), amount: 9, currency: 'USD', date: `${thisMonth}-02`, note: 'two tabs row' });
  await open(page, blank, '/transactions');
  const second = await page.context().newPage();
  await second.goto('/transactions');

  for (const tab of [page, second]) {
    const item = tab.locator('#main-content div.group', { hasText: 'two tabs row' });
    await item.getByRole('button', { name: 'Delete transaction' }).click();
    await tab.getByRole('button', { name: 'Yes, Delete' }).click();
    await expect(tab.getByText('Deleted successfully')).toBeVisible(); // server answered
    await expect(item).toHaveCount(0);
  }
  const { data } = await adminClient().from('transactions').select('id').eq('id', (row as { id: string }).id);
  expect(data).toEqual([]);
  await second.reload();
  await expect(second.getByRole('heading', { name: 'Transactions' })).toBeVisible();
  await second.close();
});

test('after signing out, Back does not show the dashboard again', async ({ page }) => {
  const user = await createUser();
  await insert('transactions', { user_id: user.id, type: 'Spending', category_id: await systemCategoryId('Food'), amount: 31, currency: 'USD', date: `${thisMonth}-01`, note: 'private row' });
  await signIn(page, user);
  await expect(page.getByText('private row').first()).toBeVisible();
  await page.locator('#app-sidebar').getByRole('button', { name: 'Logout' }).click();
  await page.waitForURL('**/login**');
  await page.goBack();
  // A cached copy must not stay on screen: the page is re-requested and sent to login.
  await expect(page.getByText('private row')).toHaveCount(0, { timeout: 15_000 });
  await expect(page).toHaveURL(/\/login/);
});
