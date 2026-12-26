-- 002_rls_hardening.sql  (idempotent: safe to run more than once)
--
-- Run in the Supabase SQL editor. Everything is in one transaction: if any
-- statement or the final assertions fail, NOTHING is applied.
--
-- What it does
--   1. Drops EVERY existing policy on the app tables (live DB had drifted from
--      schema.sql, e.g. duplicate policy names) and recreates one canonical set.
--   2. Every INSERT/UPDATE policy has WITH CHECK, so a row can never be created
--      for, or moved to, another user.
--   3. salary_allocations: explicit per-operation policies; the salary must
--      belong to auth.uid() on both INSERT and UPDATE.
--   4. usage_tracking, user_activity_logs, error_logs, subscriptions,
--      system_config: read-only (or no access) for users. Writes are
--      service_role only (service_role bypasses RLS).
--   5. Table privileges: anon gets nothing; authenticated loses TRUNCATE /
--      REFERENCES / TRIGGER everywhere (TRUNCATE is not subject to RLS) and
--      write privileges on the read-only tables. RLS stays the main gate.
--   6. Pins search_path on the trigger functions (incl. SECURITY DEFINER
--      handle_new_user) without changing their bodies.
--
-- Behaviour notes
--   * error_logs: users can no longer read it (stack traces are internal). The
--     app never reads it. Service role only.
--   * users: no DELETE policy (account deletion is done by the server using the
--     admin API). A constrained INSERT policy is kept because
--     SupabaseAuthProvider creates a missing profile row as a fallback.
--
-- BEFORE RUNNING: any custom policy you created by hand on these tables in the
-- dashboard will be dropped.

BEGIN;

-- ------------------------------------------------------------
-- 0) Make sure RLS is enabled everywhere
-- ------------------------------------------------------------
ALTER TABLE IF EXISTS public.users              ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.transactions       ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.goals              ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.salaries           ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.salary_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.subscriptions      ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.usage_tracking     ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.user_activity_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.error_logs         ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.custom_categories  ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.system_config      ENABLE ROW LEVEL SECURITY;

-- ------------------------------------------------------------
-- 1) Drop every existing policy on these tables
-- ------------------------------------------------------------
DO $$
DECLARE
  p RECORD;
BEGIN
  FOR p IN
    SELECT schemaname, tablename, policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename IN (
        'users', 'transactions', 'goals', 'salaries', 'salary_allocations',
        'subscriptions', 'usage_tracking', 'user_activity_logs', 'error_logs',
        'custom_categories', 'system_config'
      )
  LOOP
    EXECUTE format('DROP POLICY %I ON %I.%I', p.policyname, p.schemaname, p.tablename);
  END LOOP;
END
$$;

-- ------------------------------------------------------------
-- 2) users
--    SELECT/UPDATE own row. Tier/billing columns are additionally protected
--    by the protect_user_columns trigger from migration 001.
--    INSERT only for the client-side fallback profile creation, locked to a
--    safe default row for the caller.
-- ------------------------------------------------------------
CREATE POLICY "users_select_own" ON public.users
  FOR SELECT TO authenticated
  USING (id = (SELECT auth.uid()));

CREATE POLICY "users_insert_own_default" ON public.users
  FOR INSERT TO authenticated
  WITH CHECK (
    id = (SELECT auth.uid())
    AND email = (SELECT auth.jwt() ->> 'email')
    AND subscription_tier = 'Free'
    AND stripe_customer_id IS NULL
    AND COALESCE(email_verified, false) = false
  );

CREATE POLICY "users_update_own" ON public.users
  FOR UPDATE TO authenticated
  USING (id = (SELECT auth.uid()))
  WITH CHECK (id = (SELECT auth.uid()));

-- ------------------------------------------------------------
-- 3) transactions / goals / salaries (full CRUD on own rows)
-- ------------------------------------------------------------
CREATE POLICY "transactions_select_own" ON public.transactions
  FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY "transactions_insert_own" ON public.transactions
  FOR INSERT TO authenticated WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY "transactions_update_own" ON public.transactions
  FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY "transactions_delete_own" ON public.transactions
  FOR DELETE TO authenticated USING (user_id = (SELECT auth.uid()));

CREATE POLICY "goals_select_own" ON public.goals
  FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY "goals_insert_own" ON public.goals
  FOR INSERT TO authenticated WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY "goals_update_own" ON public.goals
  FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY "goals_delete_own" ON public.goals
  FOR DELETE TO authenticated USING (user_id = (SELECT auth.uid()));

CREATE POLICY "salaries_select_own" ON public.salaries
  FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY "salaries_insert_own" ON public.salaries
  FOR INSERT TO authenticated WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY "salaries_update_own" ON public.salaries
  FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY "salaries_delete_own" ON public.salaries
  FOR DELETE TO authenticated USING (user_id = (SELECT auth.uid()));

-- ------------------------------------------------------------
-- 4) salary_allocations (no user_id column: ownership via parent salary)
-- ------------------------------------------------------------
CREATE POLICY "salary_allocations_select_own" ON public.salary_allocations
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.salaries s
    WHERE s.id = salary_allocations.salary_id
      AND s.user_id = (SELECT auth.uid())
  ));

CREATE POLICY "salary_allocations_insert_own" ON public.salary_allocations
  FOR INSERT TO authenticated
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.salaries s
    WHERE s.id = salary_allocations.salary_id
      AND s.user_id = (SELECT auth.uid())
  ));

CREATE POLICY "salary_allocations_update_own" ON public.salary_allocations
  FOR UPDATE TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.salaries s
    WHERE s.id = salary_allocations.salary_id
      AND s.user_id = (SELECT auth.uid())
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.salaries s
    WHERE s.id = salary_allocations.salary_id
      AND s.user_id = (SELECT auth.uid())
  ));

CREATE POLICY "salary_allocations_delete_own" ON public.salary_allocations
  FOR DELETE TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.salaries s
    WHERE s.id = salary_allocations.salary_id
      AND s.user_id = (SELECT auth.uid())
  ));

-- ------------------------------------------------------------
-- 5) custom_categories (SELECT / INSERT / DELETE; nothing edits categories)
-- ------------------------------------------------------------
CREATE POLICY "custom_categories_select_own" ON public.custom_categories
  FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY "custom_categories_insert_own" ON public.custom_categories
  FOR INSERT TO authenticated WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY "custom_categories_delete_own" ON public.custom_categories
  FOR DELETE TO authenticated USING (user_id = (SELECT auth.uid()));

-- ------------------------------------------------------------
-- 6) Read-only for users: subscriptions, usage_tracking, user_activity_logs
--    (writes only via service_role, which bypasses RLS)
-- ------------------------------------------------------------
CREATE POLICY "subscriptions_select_own" ON public.subscriptions
  FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));

CREATE POLICY "usage_tracking_select_own" ON public.usage_tracking
  FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));

CREATE POLICY "user_activity_logs_select_own" ON public.user_activity_logs
  FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));

-- error_logs: intentionally NO policy => users cannot read or write it.

-- system_config: readable by signed-in users, writable by nobody but service_role
CREATE POLICY "system_config_select_authenticated" ON public.system_config
  FOR SELECT TO authenticated USING (true);

-- ------------------------------------------------------------
-- 7) Table privileges (defence in depth; RLS remains the primary control)
-- ------------------------------------------------------------
REVOKE ALL ON TABLE
  public.users, public.transactions, public.goals, public.salaries,
  public.salary_allocations, public.subscriptions, public.usage_tracking,
  public.user_activity_logs, public.error_logs, public.custom_categories,
  public.system_config
FROM anon;

-- TRUNCATE ignores RLS; REFERENCES/TRIGGER are never needed by app users
REVOKE TRUNCATE, REFERENCES, TRIGGER ON TABLE
  public.users, public.transactions, public.goals, public.salaries,
  public.salary_allocations, public.subscriptions, public.usage_tracking,
  public.user_activity_logs, public.error_logs, public.custom_categories,
  public.system_config
FROM authenticated;

REVOKE INSERT, UPDATE, DELETE ON TABLE
  public.subscriptions, public.usage_tracking, public.user_activity_logs,
  public.system_config
FROM authenticated;

REVOKE ALL ON TABLE public.error_logs FROM authenticated;

-- users: no client-side DELETE (account deletion goes through the admin API)
REVOKE DELETE ON TABLE public.users FROM authenticated;
-- custom_categories: no UPDATE path exists
REVOKE UPDATE ON TABLE public.custom_categories FROM authenticated;

-- ------------------------------------------------------------
-- 8) Pin search_path on trigger functions (bodies untouched)
-- ------------------------------------------------------------
DO $$
BEGIN
  IF to_regprocedure('public.handle_new_user()') IS NOT NULL THEN
    ALTER FUNCTION public.handle_new_user() SET search_path = public;
  END IF;
  IF to_regprocedure('public.update_updated_at_column()') IS NOT NULL THEN
    ALTER FUNCTION public.update_updated_at_column() SET search_path = public;
  END IF;
  IF to_regprocedure('public.protect_user_columns()') IS NOT NULL THEN
    ALTER FUNCTION public.protect_user_columns() SET search_path = public;
  END IF;
END
$$;

-- ------------------------------------------------------------
-- 9) Assertions: abort (and roll back) if the end state is not what we expect
-- ------------------------------------------------------------
DO $$
DECLARE
  t TEXT;
  bad TEXT;
BEGIN
  -- RLS enabled on every table
  FOREACH t IN ARRAY ARRAY[
    'users', 'transactions', 'goals', 'salaries', 'salary_allocations',
    'subscriptions', 'usage_tracking', 'user_activity_logs', 'error_logs',
    'custom_categories', 'system_config'
  ] LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relname = t AND c.relrowsecurity
    ) THEN
      RAISE EXCEPTION 'RLS is not enabled on public.%', t;
    END IF;
  END LOOP;

  -- No permissive INSERT/UPDATE/ALL policy may lack WITH CHECK
  SELECT string_agg(tablename || '.' || policyname, ', ') INTO bad
  FROM pg_policies
  WHERE schemaname = 'public'
    AND cmd IN ('INSERT', 'UPDATE', 'ALL')
    AND with_check IS NULL;
  IF bad IS NOT NULL THEN
    RAISE EXCEPTION 'Policies without WITH CHECK: %', bad;
  END IF;

  -- No policy may be wide open (qual or with_check = true) on user data tables,
  -- except the intentional system_config read policy
  SELECT string_agg(tablename || '.' || policyname, ', ') INTO bad
  FROM pg_policies
  WHERE schemaname = 'public'
    AND tablename <> 'system_config'
    AND (qual = 'true' OR with_check = 'true');
  IF bad IS NOT NULL THEN
    RAISE EXCEPTION 'Wide-open policies: %', bad;
  END IF;

  -- Read-only tables must have SELECT only
  SELECT string_agg(tablename || '.' || policyname, ', ') INTO bad
  FROM pg_policies
  WHERE schemaname = 'public'
    AND tablename IN ('subscriptions', 'usage_tracking', 'user_activity_logs', 'error_logs', 'system_config')
    AND cmd <> 'SELECT';
  IF bad IS NOT NULL THEN
    RAISE EXCEPTION 'Write policies on read-only tables: %', bad;
  END IF;
END
$$;

COMMIT;

-- ------------------------------------------------------------
-- Review: final policy list (table x operation)
-- ------------------------------------------------------------
SELECT tablename, cmd, policyname, roles, qual AS using_expr, with_check
FROM pg_policies
WHERE schemaname = 'public'
ORDER BY tablename, cmd, policyname;
