import { adminClient, E2E_EMAIL_PREFIX } from './env';

/** Deletes every e2e user (cascades to all their rows), including leftovers from crashed runs. */
export default async function globalTeardown() {
  const admin = adminClient();
  const { data, error } = await admin
    .from('users')
    .select('id')
    .like('email', `${E2E_EMAIL_PREFIX}%@example.com`);
  if (error) throw new Error(`E2E teardown lookup failed: ${error.message}`);

  for (const { id } of data ?? []) {
    const { error: delError } = await admin.auth.admin.deleteUser(id);
    if (delError) console.error(`E2E teardown: could not delete ${id}: ${delError.message}`);
  }
}
