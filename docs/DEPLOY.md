# Deploying BudgetBuddy on Netlify

BudgetBuddy is a Next.js 15 app backed by Supabase (Postgres and Auth). Netlify runs it with its built-in Next.js support: server pages, Server Actions and middleware become Netlify Functions, with no extra configuration.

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

## 2. Netlify site

1. In Netlify, choose **Add new site > Import an existing project** and pick the repository.
2. Build settings (Netlify detects Next.js and fills these in):
   - Build command: `npm run build`
   - Publish directory: `.next`
3. Node version: under **Site configuration > Environment variables**, add `NODE_VERSION` = `22` (the version CI uses).

## 3. Environment variables

**Site configuration > Environment variables**:

| Name | Where to find it in Supabase | Notes |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Project Settings > API > Project URL | Sent to the browser. Needed at build time. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Project Settings > API > anon public key | Sent to the browser. Needed at build time. |
| `SUPABASE_SERVICE_ROLE_KEY` | Project Settings > API > service_role key | **Secret.** Mark it as secret and limit its scope to Functions. It bypasses Row Level Security and is used only to delete an account (`src/lib/db/admin.ts`). |

The Content Security Policy in `next.config.ts` allows the Supabase URL it finds at build time, so build again after changing `NEXT_PUBLIC_SUPABASE_URL`. **Deploys > Trigger deploy > Clear cache and deploy site** does that.

## 4. Supabase Auth settings

In the Supabase dashboard, not in SQL.

**Authentication > URL Configuration**
- **Site URL**: your Netlify URL, for example `https://your-site.netlify.app`, or your own domain.
- **Redirect URLs**: add
  - `https://your-site.netlify.app/**`
  - `https://deploy-preview-*--your-site.netlify.app/**` (so Deploy Previews work)
  - `http://localhost:3000/**` for local development

**Authentication > Providers > Email**
- **Confirm email**: on for a public site, so people must verify their address before signing in. With it off, anyone can sign up with an address they do not own.

**Authentication > Rate Limits**
- Keep Supabase's defaults or lower them. The app's own sign-in limit (20 per IP address every 15 minutes) is kept in memory, and on Netlify each function instance has its own memory, so Supabase's limits are the ones that always apply.

## 5. Deploy and check

Every push to the production branch deploys. Pull requests get a Deploy Preview.

After a deploy:
- Sign up, confirm the email, and sign in. Add a transaction: it appears on the dashboard.
- Sign out: opening `/dashboard` sends you to `/login`.
- Open the browser console on a few pages: there should be no Content Security Policy errors. The policy is enforced, so an error means something on the page was blocked.
- `curl -I https://your-site.netlify.app/login` shows `content-security-policy`, `strict-transport-security`, `x-frame-options: DENY` and `x-content-type-options: nosniff`.

## CI

`.github/workflows/ci.yml` runs lint, typecheck, unit tests and a build. It is started by hand (`workflow_dispatch`); add `push` and `pull_request` triggers to run it on every change. The optional end-to-end job needs the Supabase values as repository secrets and should point at a test project.
