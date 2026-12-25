# Deploying BudgetBuddy

BudgetBuddy is a Next.js app with Supabase (Postgres + Auth). It runs on Vercel
or any Node host.

## 1. Supabase project

1. Create a project at supabase.com.
2. In the SQL editor, run these files in order:
   1. `supabase/sql/schema.sql`
   2. `supabase/migrations/001_lock_tier_columns.sql`
   3. `supabase/migrations/002_rls_hardening.sql`
   4. `supabase/migrations/002b_allocations_updated_at.sql`
   5. `supabase/migrations/003_aggregates.sql`
   6. `supabase/migrations/004_categories.sql`
3. Run `supabase/tests/rls_check.sql`; every row should say PASS.

> The original production database was changed by hand in places, so a fresh
> project built from these files is close to, but not guaranteed identical to,
> production. Verify it on a throwaway project before relying on it.

## 2. Supabase Auth settings (dashboard, not SQL)

Authentication > URL Configuration:
- **Site URL**: your deployed URL, e.g. `https://your-app.vercel.app`
- **Redirect URLs**: add `https://your-app.vercel.app/**` and
  `http://localhost:3000/**` for local development.

Authentication > Providers > Email:
- **Confirm email**: on for production (users must verify before signing in).
  Turn it off only on a throwaway test project, or e2e sign-ups will block.

## 3. Environment variables (Vercel > Settings > Environment Variables)

| Name | Where to find it | Exposed to browser |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Project Settings > API > Project URL | yes |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Project Settings > API > anon public | yes |
| `SUPABASE_SERVICE_ROLE_KEY` | Project Settings > API > service_role | **never** |

Mark the service role key as server-only. It bypasses RLS and is used only for
account deletion (`src/lib/db/admin.ts`). Redeploy after changing variables.

## 4. Deploy

Import the repo in Vercel (framework: Next.js, defaults are fine). Every push
to the production branch redeploys. Run `npm run build` locally first.

## 5. Checks after a deploy

- Sign up and log in; add a transaction; it appears on the dashboard.
- Log out; `/dashboard` redirects to `/login`.
- Browser console shows no CSP violations (the policy is enforced, so a
  violation means something on the page was blocked).

## CI

`.github/workflows/ci.yml` is manual (`workflow_dispatch`) to save Actions
minutes. Add `push` / `pull_request` triggers when minutes allow.
