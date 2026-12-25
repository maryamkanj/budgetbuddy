import { randomBytes } from 'node:crypto';
import { test as base, expect, type Page } from '@playwright/test';
import { adminClient, E2E_EMAIL_PREFIX } from './env';

/** Tests here fail on any CSP violation or uncaught page error. */
export const test = base.extend<{ cleanConsole: void }>({
  cleanConsole: [async ({ page }, use) => {
    const problems: string[] = [];
    page.on('console', (m) => { if (/Content Security Policy/i.test(m.text())) problems.push(m.text()); });
    page.on('pageerror', (e) => problems.push(e.message));
    await use();
    expect(problems).toEqual([]);
  }, { auto: true }],
});

export const newEmail = () => `${E2E_EMAIL_PREFIX}${randomBytes(4).toString('hex')}@example.com`;
export const newPassword = () => `E2e!${randomBytes(9).toString('hex')}`;

export interface TestUser { id: string; email: string; password: string }

/** A confirmed throwaway user (Free plan). Global teardown deletes it. */
export async function createUser(password = newPassword()): Promise<TestUser> {
  const email = newEmail();
  const { data, error } = await adminClient().auth.admin.createUser({
    email, password, email_confirm: true, user_metadata: { name: 'E2E Extra' },
  });
  if (error || !data.user) throw new Error(`E2E user creation failed: ${error?.message}`);
  return { id: data.user.id, email, password };
}

export async function fillSignIn(page: Page, email: string, password: string) {
  await page.locator('#email').fill(email);
  await page.locator('#password').fill(password);
  await page.getByRole('button', { name: 'Sign In' }).click();
}

export async function signIn(page: Page, user: TestUser) {
  await page.goto('/login');
  await fillSignIn(page, user.email, user.password);
  await page.waitForURL('**/dashboard', { timeout: 60_000 });
}

export async function insert(table: string, rows: object | object[]) {
  const { data, error } = await adminClient().from(table).insert(rows).select();
  if (error) throw new Error(`E2E insert into ${table} failed: ${error.message}`);
  return data!;
}

export async function count(table: string, userId: string): Promise<number> {
  const { count: n, error } = await adminClient().from(table).select('id', { count: 'exact', head: true }).eq('user_id', userId);
  if (error) throw error;
  return n ?? 0;
}
