-- 005_db_rules.sql  (idempotent: safe to run more than once)
--
-- Enforces in the database the rules the Server Actions already check, so a
-- signed-in user calling the Supabase API directly cannot bypass them:
--   1. Plan limits: transactions per calendar month (UTC, counted by created_at),
--      goals, salaries. The numbers must match src/lib/config/plans.ts.
--   2. Custom categories only on paid plans (matches canUseCustomCategories).
--   3. created_at on a new transaction is always now(), so it cannot be
--      backdated to dodge the monthly count.
--   4. Salary allocations: total per salary <= 100%; allocated_amount is always
--      base_salary x percentage, recomputed when the salary changes.
--   5. Goal status is derived: Completed when current >= target, otherwise
--      Active, unless the user marked it Failed. Overdue is never stored.
--   6. Length limits that match the zod schemas (note 500, goal title 100,
--      salary name 100, company 100). Added NOT VALID: existing rows are left
--      alone, every new or changed row is checked.
--
-- All functions run with the caller's rights (no SECURITY DEFINER): each user's
-- own rows are visible to them through row-level security, which is all the
-- checks need.
-- Limits (1, 2) do not apply to trusted contexts: the service role (server-only
-- key, used for account deletion and tests) and the SQL editor. Derivations
-- (3, 4, 5) apply to everyone.
-- Errors use SQLSTATE 23514 (check_violation); the app maps it to a generic message,
-- and the Server Actions reject these cases first with a specific one.

BEGIN;

-- ------------------------------------------------------------------
-- Helpers
-- ------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.is_trusted_context()
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  -- Only the request's role decides: anon and signed-in users are 'anon' and
  -- 'authenticated'; the service key is 'service_role'; the SQL editor has no
  -- request, so NULL. (current_user is not used: inside a SECURITY DEFINER
  -- function it is the owner, which would trust everyone.)
  SELECT coalesce(auth.role(), 'service_role') = 'service_role';
$$;

-- NULL means unlimited. Keep in step with src/lib/config/plans.ts.
CREATE OR REPLACE FUNCTION public.plan_limit(p_tier public.subscription_tier, p_resource text)
RETURNS integer
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE p_tier
    WHEN 'Free' THEN CASE p_resource WHEN 'transactions' THEN 200 WHEN 'goals' THEN 10 WHEN 'salaries' THEN 2 END
    WHEN 'Pro' THEN CASE p_resource WHEN 'salaries' THEN 5 END
    ELSE NULL
  END;
$$;

CREATE OR REPLACE FUNCTION public.user_tier(p_user uuid)
RETURNS public.subscription_tier
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  -- Runs with the caller's rights: row-level security lets a user read only
  -- their own row, so this cannot reveal anyone else's plan.
  SELECT coalesce((SELECT subscription_tier FROM public.users WHERE id = p_user), 'Free'::public.subscription_tier);
$$;

-- ------------------------------------------------------------------
-- 1 + 3. Plan limits on insert (and fixed created_at for transactions)
-- ------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.enforce_plan_limit()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_resource text := TG_TABLE_NAME;      -- transactions | goals | salaries
  v_limit integer;
  v_count integer;
BEGIN
  IF v_resource = 'transactions' AND NOT public.is_trusted_context() THEN
    NEW.created_at := now();
  END IF;

  IF public.is_trusted_context() THEN
    RETURN NEW;
  END IF;

  v_limit := public.plan_limit(public.user_tier(NEW.user_id), v_resource);
  IF v_limit IS NULL THEN
    RETURN NEW;
  END IF;

  -- Serialise inserts per user and table, so parallel requests cannot overshoot.
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.user_id::text || ':' || v_resource, 0));

  IF v_resource = 'transactions' THEN
    SELECT count(*) INTO v_count FROM public.transactions
     WHERE user_id = NEW.user_id
       AND created_at >= date_trunc('month', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';
  ELSIF v_resource = 'goals' THEN
    SELECT count(*) INTO v_count FROM public.goals WHERE user_id = NEW.user_id;
  ELSE
    SELECT count(*) INTO v_count FROM public.salaries WHERE user_id = NEW.user_id;
  END IF;

  IF v_count >= v_limit THEN
    RAISE EXCEPTION 'Plan limit reached for %', v_resource USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS enforce_plan_limit_trigger ON public.transactions;
CREATE TRIGGER enforce_plan_limit_trigger
  BEFORE INSERT ON public.transactions
  FOR EACH ROW EXECUTE FUNCTION public.enforce_plan_limit();

DROP TRIGGER IF EXISTS enforce_plan_limit_trigger ON public.goals;
CREATE TRIGGER enforce_plan_limit_trigger
  BEFORE INSERT ON public.goals
  FOR EACH ROW EXECUTE FUNCTION public.enforce_plan_limit();

DROP TRIGGER IF EXISTS enforce_plan_limit_trigger ON public.salaries;
CREATE TRIGGER enforce_plan_limit_trigger
  BEFORE INSERT ON public.salaries
  FOR EACH ROW EXECUTE FUNCTION public.enforce_plan_limit();

-- created_at cannot be changed later either (it is what the monthly count uses).
CREATE OR REPLACE FUNCTION public.keep_transaction_created_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_trusted_context() THEN
    NEW.created_at := OLD.created_at;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS keep_transaction_created_at_trigger ON public.transactions;
CREATE TRIGGER keep_transaction_created_at_trigger
  BEFORE UPDATE ON public.transactions
  FOR EACH ROW EXECUTE FUNCTION public.keep_transaction_created_at();

CREATE INDEX IF NOT EXISTS idx_transactions_user_created_at
  ON public.transactions (user_id, created_at);

-- ------------------------------------------------------------------
-- 2. Custom categories are a paid feature
-- ------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.enforce_custom_category_plan()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF public.is_trusted_context() OR NEW.user_id IS NULL THEN
    RETURN NEW;
  END IF;
  IF public.user_tier(NEW.user_id) = 'Free' THEN
    RAISE EXCEPTION 'Custom categories need a paid plan' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS enforce_custom_category_plan_trigger ON public.categories;
CREATE TRIGGER enforce_custom_category_plan_trigger
  BEFORE INSERT ON public.categories
  FOR EACH ROW EXECUTE FUNCTION public.enforce_custom_category_plan();

DO $$
BEGIN
  IF to_regclass('public.custom_categories') IS NOT NULL THEN
    EXECUTE 'DROP TRIGGER IF EXISTS enforce_custom_category_plan_trigger ON public.custom_categories';
    EXECUTE 'CREATE TRIGGER enforce_custom_category_plan_trigger
               BEFORE INSERT ON public.custom_categories
               FOR EACH ROW EXECUTE FUNCTION public.enforce_custom_category_plan()';
  END IF;
END;
$$;

-- ------------------------------------------------------------------
-- 4. Salary allocations: <= 100% per salary, derived amount
-- ------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.enforce_allocation_rules()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_base numeric;
  v_currency public.currency_type;
  v_other numeric;
BEGIN
  -- Lock the salary row: concurrent allocation writes on one salary run one at a time.
  SELECT base_salary, currency INTO v_base, v_currency
    FROM public.salaries WHERE id = NEW.salary_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Salary not found' USING ERRCODE = '23503';
  END IF;

  SELECT coalesce(sum(percentage), 0) INTO v_other
    FROM public.salary_allocations
   WHERE salary_id = NEW.salary_id
     AND id IS DISTINCT FROM NEW.id;

  IF v_other + NEW.percentage > 100 THEN
    RAISE EXCEPTION 'Allocations cannot exceed 100%% of the salary' USING ERRCODE = '23514';
  END IF;

  NEW.allocated_amount := round(v_base * NEW.percentage / 100, CASE WHEN v_currency = 'LBP' THEN 0 ELSE 2 END);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS enforce_allocation_rules_trigger ON public.salary_allocations;
CREATE TRIGGER enforce_allocation_rules_trigger
  BEFORE INSERT OR UPDATE ON public.salary_allocations
  FOR EACH ROW EXECUTE FUNCTION public.enforce_allocation_rules();

-- When the salary amount or currency changes, recompute its allocations.
CREATE OR REPLACE FUNCTION public.recompute_allocations_on_salary_change()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.base_salary IS DISTINCT FROM OLD.base_salary OR NEW.currency IS DISTINCT FROM OLD.currency THEN
    UPDATE public.salary_allocations
       SET allocated_amount = round(NEW.base_salary * percentage / 100, CASE WHEN NEW.currency = 'LBP' THEN 0 ELSE 2 END)
     WHERE salary_id = NEW.id;
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS recompute_allocations_trigger ON public.salaries;
CREATE TRIGGER recompute_allocations_trigger
  AFTER UPDATE OF base_salary, currency ON public.salaries
  FOR EACH ROW EXECUTE FUNCTION public.recompute_allocations_on_salary_change();

-- ------------------------------------------------------------------
-- 5. Goal status is derived (same rules as src/lib/utils/goals.ts)
-- ------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.derive_goal_status()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.status IS DISTINCT FROM 'Failed' THEN
    NEW.status := CASE
      WHEN NEW.target_amount > 0 AND coalesce(NEW.current_amount, 0) >= NEW.target_amount THEN 'Completed'
      ELSE 'Active'
    END;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS derive_goal_status_trigger ON public.goals;
CREATE TRIGGER derive_goal_status_trigger
  BEFORE INSERT OR UPDATE ON public.goals
  FOR EACH ROW EXECUTE FUNCTION public.derive_goal_status();

-- ------------------------------------------------------------------
-- 6. Length limits (NOT VALID: checks new and changed rows only)
-- ------------------------------------------------------------------

ALTER TABLE public.transactions DROP CONSTRAINT IF EXISTS transactions_note_length;
ALTER TABLE public.transactions ADD CONSTRAINT transactions_note_length
  CHECK (note IS NULL OR char_length(note) <= 500) NOT VALID;

ALTER TABLE public.goals DROP CONSTRAINT IF EXISTS goals_title_length;
ALTER TABLE public.goals ADD CONSTRAINT goals_title_length
  CHECK (char_length(title) <= 100) NOT VALID;

ALTER TABLE public.salaries DROP CONSTRAINT IF EXISTS salaries_name_length;
ALTER TABLE public.salaries ADD CONSTRAINT salaries_name_length
  CHECK ((salary_name IS NULL OR char_length(salary_name) <= 100)
     AND (company_name IS NULL OR char_length(company_name) <= 100)) NOT VALID;

COMMIT;
