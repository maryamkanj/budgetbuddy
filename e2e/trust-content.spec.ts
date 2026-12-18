import { test, expect } from '@playwright/test';
import { login } from './helpers';

// Step 21: no fake SaaS claims, honest demo labelling, trust signals present.

const REMOVED = /team collaboration|api access|custom integrations|phone support|sla guarantee|ad-free|priority (email )?support|join thousands|privacy@/i;

test('demo plans, trust note, privacy page and footer', async ({ page }) => {
  // public pages: privacy + login carry the disclaimer, no fake claims
  await page.goto('/privacy-policy');
  await expect(page.getByRole('heading', { name: 'Privacy Policy' })).toBeVisible();
  await expect(page.getByText('How your data is protected').first()).toBeVisible();
  await expect(page.getByText(/not financial advice/i).first()).toBeVisible();
  expect(await page.locator('body').innerText()).not.toMatch(REMOVED);

  await page.goto('/login');
  await expect(page.getByText(/Portfolio project, not financial advice/)).toBeVisible();
  expect(await page.locator('body').innerText()).not.toMatch(REMOVED);

  await login(page);

  // footer in app shell
  await page.goto('/dashboard');
  await expect(page.getByText(/Portfolio project, not financial advice/)).toBeVisible();

  // plans page is clearly a demo, no removed features, no live upgrade buttons
  await page.goto('/subscription');
  await expect(page.getByRole('heading', { name: /Plans \(demo, no real payments\)/ })).toBeVisible();
  await expect(page.getByText(/Demo plans: no real payments/)).toBeVisible();
  expect(await page.locator('body').innerText()).not.toMatch(REMOVED);
  await expect(page.getByRole('button', { name: 'Demo only' }).first()).toBeDisabled();
  await expect(page.getByText('Team collaboration')).toHaveCount(0);

  // settings: demo wording + data protection note
  await page.goto('/settings?tab=subscription');
  await expect(page.getByText(/Demo plans only/)).toBeVisible();
  await expect(page.getByRole('button', { name: /View demo plans/ })).toBeVisible();
  await page.goto('/settings?tab=data');
  await expect(page.getByText('How your data is protected')).toBeVisible();
  await expect(page.getByText(/Row Level Security/)).toBeVisible();

  // sidebar label
  await expect(page.getByRole('link', { name: 'Plans (demo)' }).first()).toBeVisible();
});
