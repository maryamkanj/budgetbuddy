import { adminClient } from './env';
import { test, createUser, signIn, fillSignIn, newEmail, newPassword } from './users';
import { expect } from '@playwright/test';

// Sign-up, sign-in, profile, password, log out and account deletion.

test('signed-out visitors are sent to login, and returned afterwards', async ({ page }) => {
  for (const path of ['/dashboard', '/transactions', '/wallets', '/goals', '/salaries', '/reports', '/settings', '/subscription']) {
    await page.goto(path);
    await expect(page).toHaveURL(new RegExp(`/login\\?redirectTo=${encodeURIComponent(path)}`));
  }

  const user = await createUser();
  await page.goto('/reports?year=2025');
  await fillSignIn(page, user.email, 'Wrong!pass1');
  await expect(page.getByText('Invalid email or password')).toBeVisible();
  await fillSignIn(page, user.email, user.password);
  await expect(page).toHaveURL(/\/reports\?year=2025$/);
});

test('register through the form; a taken email gets a generic error', async ({ page }) => {
  const email = newEmail();
  const password = newPassword();

  const register = async () => {
    await page.goto('/register');
    await page.locator('#name').fill('E2E Registered');
    await page.locator('#email').fill(email);
    await page.locator('#password').fill(password);
    await page.locator('#confirmPassword').fill(password);
    await page.getByRole('button', { name: 'Create Account' }).click();
  };

  await register();
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 60_000 });
  await expect(page.getByText(email).first()).toBeVisible();

  await page.context().clearCookies();
  await register();
  await expect(page.getByText('Could not create account. Please check your details and try again.')).toBeVisible();
  await expect(page).toHaveURL(/\/register/);
});

test('profile, password change, log out and account deletion', async ({ page }) => {
  // Spaces at both ends: the current password must be checked exactly as typed.
  const user = await createUser(` ${newPassword()} `);
  const nextPassword = newPassword();
  await signIn(page, user);

  await page.goto('/settings');
  await page.getByRole('button', { name: 'Edit Profile' }).click();
  await page.locator('#name').fill('Renamed Person');
  await page.getByRole('button', { name: 'Save Changes' }).click();
  await expect(page.getByText('Profile updated successfully')).toBeVisible();
  await page.reload();
  await expect(page.locator('#name')).toHaveValue('Renamed Person');

  await page.goto('/settings?tab=account');
  await page.getByRole('button', { name: 'Update Security Password' }).click();
  const change = async (current: string) => {
    await page.locator('#old-password').fill(current);
    await page.locator('#new-password').fill(nextPassword);
    await page.locator('#confirm-password').fill(nextPassword);
    await page.getByRole('button', { name: 'Save New Password' }).click();
  };
  await change('Wrong!pass1');
  await expect(page.getByText('Incorrect current password provided')).toBeVisible();
  await change(user.password);
  await expect(page.getByText('Password updated successfully')).toBeVisible();

  await page.getByRole('button', { name: 'Log Out' }).click();
  await expect(page).toHaveURL(/\/login/);
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/login/);

  await signIn(page, { ...user, password: nextPassword });
  await page.goto('/settings?tab=account');
  await page.getByRole('button', { name: 'Delete Account' }).click();
  await page.locator('#delete-account-password').fill('Wrong!pass1');
  await page.getByRole('button', { name: 'Delete my account' }).click();
  await expect(page.getByText('Incorrect password')).toBeVisible();
  await page.locator('#delete-account-password').fill(nextPassword);
  await page.getByRole('button', { name: 'Delete my account' }).click();
  await expect(page).toHaveURL(/\/login/);

  const { count } = await adminClient().from('users').select('id', { count: 'exact', head: true }).eq('id', user.id);
  expect(count).toBe(0);
});

test('logging out on one device sends the other to login, without a redirect loop', async ({ page, browser }) => {
  const user = await createUser();
  const other = await (await browser.newContext()).newPage();
  await signIn(page, user);
  await signIn(other, user);
  await other.locator('#app-sidebar').getByRole('button', { name: 'Logout' }).click();
  await expect(other).toHaveURL(/\/login/);
  await other.context().close();

  await page.goto('/dashboard');
  await expect(page.locator('#email')).toBeVisible();
  await expect(page).toHaveURL(/\/login/);
});

test('repeated wrong passwords are locked out', async ({ page }) => {
  const email = newEmail(); // no such account: nothing real gets locked
  await page.goto('/login');
  for (let i = 0; i < 5; i++) {
    await fillSignIn(page, email, 'Wrong!pass1');
    await expect(page.getByRole('button', { name: 'Sign In' })).toBeEnabled();
  }
  await fillSignIn(page, email, 'Wrong!pass1');
  await expect(page.getByText('Too many attempts. Please try again later.')).toBeVisible();
});
