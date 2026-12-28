import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { type Page } from '@playwright/test';
import { giveOwnIp } from './users';

// The app limits sign-ins to 5 per 15 min per IP + email, so the suite logs in
// through the UI once and reuses the session cookies for every later test.
const SESSION_FILE = path.resolve(__dirname, '..', 'test-results', '.e2e-session.json');

async function uiLogin(page: Page, email: string, password: string) {
  await giveOwnIp(page);
  await page.goto('/login');
  await page.locator('#email').fill(email);
  await page.locator('#password').fill(password);
  await page.getByRole('button', { name: 'Sign In' }).click();
  await page.waitForURL('**/dashboard', { timeout: 60_000 });
}

export async function login(page: Page) {
  const email = process.env.E2E_EMAIL;
  const password = process.env.E2E_PASSWORD;
  if (!email || !password) throw new Error('E2E credentials missing (global setup did not run)');

  if (existsSync(SESSION_FILE)) {
    const saved = JSON.parse(readFileSync(SESSION_FILE, 'utf8')) as { email: string; cookies: Parameters<ReturnType<Page['context']>['addCookies']>[0] };
    if (saved.email === email) {
      await page.context().addCookies(saved.cookies);
      // /login redirects to the dashboard only if Supabase still accepts the
      // session; an earlier logout test may have ended it.
      await page.goto('/login');
      if (/\/dashboard/.test(page.url())) return;
      await page.context().clearCookies();
    }
  }

  await uiLogin(page, email, password);
  mkdirSync(path.dirname(SESSION_FILE), { recursive: true });
  writeFileSync(SESSION_FILE, JSON.stringify({ email, cookies: await page.context().cookies() }));
}
