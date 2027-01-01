import { expect } from '@playwright/test';
import { adminClient } from './env';
import { test, createUser, signIn } from './users';

// The server decides "this month" from the profile timezone and the forms use
// the device's date. New accounts start on UTC; the app must switch the profile
// to the device's timezone so both agree at month boundaries.

test.use({ timezoneId: 'Asia/Beirut' });

test('profile timezone follows the device, and totals name their month', async ({ page }) => {
  const user = await createUser();
  const profile = () => adminClient().from('users').select('timezone').eq('id', user.id).single();
  expect((await profile()).data!.timezone).toBe('UTC');

  await signIn(page, user);
  await expect.poll(async () => (await profile()).data!.timezone, { timeout: 20_000 }).toBe('Asia/Beirut');

  const month = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Beirut', month: 'long', year: 'numeric' })
    .format(new Date()).toUpperCase();
  await page.goto('/dashboard');
  await expect(page.getByText(month).first()).toBeVisible();
  await page.goto('/transactions');
  await expect(page.getByText(month).first()).toBeVisible();
});
