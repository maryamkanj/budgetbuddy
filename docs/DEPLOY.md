# Deploying BudgetBuddy on Vercel

BudgetBuddy is a Next.js 15 app backed by Supabase (Postgres and Auth). Vercel runs server pages, Server Actions and middleware with no extra configuration.

## 1. Supabase project

1. Create a project at [supabase.com](https://supabase.com).
2. In the SQL editor, run these files in this order:
   1. `supabase/sql/schema.sql`
   2. `supabase/migrations/001_lock_tier_columns.sql`
   3. `supabase/migrations/002_rls_hardening.sql`
   4. `supabase/migrations/002b_allocations_updated_at.sql`
   5. `supabase/migrations/003_aggregates.sql`
   6. `supabase/migrations/004_categories.sql`
   7. `supabase/migrations/005_db_rules.sql`
3. Run `supabase/tests/rls_check.sql`. Every row should say PASS.

Build a new project from these files on a throwaway Supabase project first, and check that sign-up, adding a transaction and the reports page all work before you rely on it.

## 2. Vercel project

1. In Vercel, choose **Add New > Project** and import the repository. Vercel detects Next.js; keep the default build settings.
2. **Function region:** `vercel.json` runs server code in Singapore (`sin1`), next to the database. Server pages make several database calls each, so a distant region makes every page slow. If your Supabase project is elsewhere (**Project Settings > General**), change the region to match.
3. Node version: **Settings > General > Node.js Version** = `22.x` (the version CI uses).

## 3. Environment variables

**Settings > Environment Variables**. Add each one for both Production and Preview:

| Name | Where to find it in Supabase | Notes |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Project Settings > API > Project URL | Sent to the browser. Needed at build time. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Project Settings > API > anon public key | Sent to the browser. Needed at build time. |
| `SUPABASE_SERVICE_ROLE_KEY` | Project Settings > API > service_role key | **Secret.** Mark it as sensitive. It bypasses Row Level Security and is used only to delete an account (`src/lib/db/admin.ts`). |

The Content Security Policy in `next.config.ts` allows the Supabase URL it finds at build time, so build again after changing `NEXT_PUBLIC_SUPABASE_URL`. In Vercel, **Deployments > Redeploy** with the build cache turned off does that. Redeploy after changing any variable: running deployments keep the old values.

Preview deployments use whatever project these variables point to. To keep test data out of production, give Preview a separate Supabase project.

## 4. Supabase Auth settings

In the Supabase dashboard, not in SQL.

**Authentication > URL Configuration**
- **Site URL**: your production URL, for example `https://your-site.vercel.app`, or your own domain.
- **Redirect URLs**: add
  - `https://your-site.vercel.app/**`
  - `https://*-your-vercel-account.vercel.app/**` (so Preview deployments work)
  - `http://localhost:3000/**` for local development

**Authentication > Providers > Email**
- **Confirm email**: on for a public site, so people must verify their address before signing in. With it off, anyone can sign up with an address they do not own.

**Authentication > Rate Limits**
- Keep Supabase's defaults or lower them. The app's own sign-in limit (20 per IP address every 15 minutes) is kept in memory, and on Vercel each function instance has its own memory, so Supabase's limits are the ones that always apply.

## 5. Deploy and check

Every push to `main` deploys to production. Other branches get a Preview deployment. If a production deploy breaks something, open the previous one under **Deployments** and choose **Instant Rollback**.

After a deploy:
- Sign up, confirm the email, and sign in. Add a transaction: it appears on the dashboard.
- Sign out: opening `/dashboard` sends you to `/login`.
- Open the browser console on a few pages: there should be no Content Security Policy errors. The policy is enforced, so an error means something on the page was blocked.
- `curl -I https://your-site.vercel.app/login` shows `content-security-policy`, `strict-transport-security`, `x-frame-options: DENY` and `x-content-type-options: nosniff`.

## CI

`.github/workflows/ci.yml` runs lint, typecheck, unit tests and a build. It is started by hand (`workflow_dispatch`); add `push` and `pull_request` triggers to run it on every change. The optional end-to-end job needs the Supabase values as repository secrets and should point at a test project.
