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

const withOwnIp = new WeakSet<Page>();

/**
 * The app allows 20 sign-ins per 15 min per IP, fewer than the whole suite needs.
 * Locally the IP is read from x-real-ip, so each page gets its own (Vercel
 * overwrites the header, so this cannot bypass the limit in production).
 */
export async function giveOwnIp(page: Page) {
  if (withOwnIp.has(page)) return;
  withOwnIp.add(page);
  const ip = `10.${[...randomBytes(3)].join('.')}`;
  await page.route(/\/(login|register)(\?|$)/, (route) =>
    route.continue({ headers: { ...route.request().headers(), 'x-real-ip': ip } }));
}

export async function fillSignIn(page: Page, email: string, password: string) {
  await giveOwnIp(page);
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

const systemCategories = new Map<string, Promise<string>>();

/** Id of a system default category, e.g. systemCategoryId('Food') or systemCategoryId('Other', 'saving'). */
export function systemCategoryId(name: string, kind: 'expense' | 'saving' | 'income' = 'expense'): Promise<string> {
  const key = `${kind}:${name}`;
  if (!systemCategories.has(key)) {
    systemCategories.set(key, (async () => {
      const { data, error } = await adminClient()
        .from('categories').select('id').is('user_id', null).eq('kind', kind).eq('name', name).single();
      if (error) throw new Error(`E2E system category ${key} not found: ${error.message}`);
      return data.id as string;
    })());
  }
  return systemCategories.get(key)!;
}

export async function count(table: string, userId: string): Promise<number> {
  const { count: n, error } = await adminClient().from(table).select('id', { count: 'exact', head: true }).eq('user_id', userId);
  if (error) throw error;
  return n ?? 0;
}
