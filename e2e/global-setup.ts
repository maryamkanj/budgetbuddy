import { randomBytes } from 'node:crypto';
import { adminClient, E2E_EMAIL_PREFIX } from './env';

/** Creates a confirmed Pro test user and exposes its credentials to the tests via env. */
export default async function globalSetup() {
  const admin = adminClient();
  const email = `${E2E_EMAIL_PREFIX}${randomBytes(4).toString('hex')}@example.com`;
  const password = `E2e!${randomBytes(9).toString('hex')}`;

  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { name: 'E2E Test' },
  });
  if (error || !data.user) throw new Error(`E2E user creation failed: ${error?.message}`);

  // Custom categories are a Pro feature; only the service role can change the tier
  const { error: tierError } = await admin
    .from('users')
    .update({ subscription_tier: 'Pro' })
    .eq('id', data.user.id);
  if (tierError) throw new Error(`E2E tier update failed: ${tierError.message}`);

  process.env.E2E_EMAIL = email;
  process.env.E2E_PASSWORD = password;
}
