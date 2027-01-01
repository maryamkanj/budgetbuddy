-- ============================================================
-- 010_recurring_transactions.sql  (repeating transactions, step 37)
-- ============================================================
-- A rule says "on day N of every month, add this transaction". The app
-- creates the due transactions when the user opens it (as that user, so
-- every existing rule applies: RLS, wallets, plan limits), dated on the day
-- they were due. Nothing runs in the background.
--
-- Two kinds of rule:
--   * a normal rule: wallet, category, amount, currency, type, day of month,
--     start, optional end;
--   * a salary rule (salary_id set): "record this salary automatically on
--     its pay day". Amount, wallet, currency and day are read from the
--     salary when the payment is created, so editing the salary is enough.
--     These columns stay NULL on the rule.
--
-- No duplicates, even if it runs twice at once (two tabs):
--   * transactions.recurring_id + UNIQUE (recurring_id, date): the same rule
--     cannot create two transactions for the same day (the app inserts with
--     ON CONFLICT DO NOTHING);
--   * last_created_on: the last due day handled, so a generated transaction
--     the user deleted is not created again.
--
-- transactions.recurring_id must point to one of the user's own rules
-- (trigger below; only when it is set). Deleting a rule keeps the
-- transactions it created (recurring_id -> NULL). Deleting an account
-- removes the rules (cascade). No DELETE triggers (see 007b).
--
-- Idempotent: safe to run more than once. Runs in one transaction.
--
-- ROLLBACK (manual; created transactions stay, as normal rows):
--   DROP TRIGGER IF EXISTS check_transaction_recurring_trigger ON public.transactions;
--   DROP FUNCTION IF EXISTS public.check_transaction_recurring();
--   ALTER TABLE public.transactions DROP CONSTRAINT IF EXISTS transactions_recurring_date_key;
--   ALTER TABLE public.transactions DROP COLUMN IF EXISTS recurring_id;
--   DROP TABLE IF EXISTS public.recurring_transactions;

BEGIN;

-- ------------------------------------------------------------------
-- 1. Rules
-- ------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.recurring_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.users (id) ON DELETE CASCADE,
  type public.transaction_type NOT NULL,
  -- normal rule only (NULL on a salary rule)
  wallet_id uuid REFERENCES public.wallets (id) ON DELETE CASCADE,
  to_wallet_id uuid REFERENCES public.wallets (id) ON DELETE CASCADE,
  category_id uuid REFERENCES public.categories (id) ON DELETE CASCADE,
  amount numeric(12,2) CHECK (amount > 0),
  currency public.currency_type,
  day_of_month smallint CHECK (day_of_month BETWEEN 1 AND 31),
  note text CHECK (char_length(note) <= 500),
  -- salary rule only
  salary_id uuid REFERENCES public.salaries (id) ON DELETE CASCADE,
  start_date date NOT NULL,
  end_date date,
  last_created_on date,
  paused boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT recurring_end_after_start CHECK (end_date IS NULL OR end_date >= start_date),
  CONSTRAINT recurring_kind CHECK (
    (salary_id IS NOT NULL AND type = 'Income')
    OR (salary_id IS NULL AND wallet_id IS NOT NULL AND category_id IS NOT NULL
        AND amount IS NOT NULL AND currency IS NOT NULL AND day_of_month IS NOT NULL
        AND (type = 'Saving') = (to_wallet_id IS NOT NULL))
  )
);

CREATE INDEX IF NOT EXISTS idx_recurring_user ON public.recurring_transactions (user_id);
CREATE UNIQUE INDEX IF NOT EXISTS recurring_one_per_salary
  ON public.recurring_transactions (salary_id) WHERE salary_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_recurring_wallet ON public.recurring_transactions (wallet_id) WHERE wallet_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_recurring_to_wallet ON public.recurring_transactions (to_wallet_id) WHERE to_wallet_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_recurring_category ON public.recurring_transactions (category_id) WHERE category_id IS NOT NULL;

ALTER TABLE public.recurring_transactions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "recurring_select_own" ON public.recurring_transactions;
CREATE POLICY "recurring_select_own" ON public.recurring_transactions
  FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS "recurring_insert_own" ON public.recurring_transactions;
CREATE POLICY "recurring_insert_own" ON public.recurring_transactions
  FOR INSERT TO authenticated WITH CHECK (user_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS "recurring_update_own" ON public.recurring_transactions;
CREATE POLICY "recurring_update_own" ON public.recurring_transactions
  FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS "recurring_delete_own" ON public.recurring_transactions;
CREATE POLICY "recurring_delete_own" ON public.recurring_transactions
  FOR DELETE TO authenticated USING (user_id = (SELECT auth.uid()));

REVOKE ALL ON TABLE public.recurring_transactions FROM anon;

-- The wallets, category and salary of a rule must be the user's own (or a
-- system category). Checked on insert and when they change.
CREATE OR REPLACE FUNCTION public.check_recurring_refs()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.wallet_id IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM public.wallets WHERE id = NEW.wallet_id AND user_id = NEW.user_id) THEN
    RAISE EXCEPTION 'Wallet not found' USING ERRCODE = 'BB400';
  END IF;
  IF NEW.to_wallet_id IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM public.wallets WHERE id = NEW.to_wallet_id AND user_id = NEW.user_id) THEN
    RAISE EXCEPTION 'Wallet not found' USING ERRCODE = 'BB400';
  END IF;
  IF NEW.category_id IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM public.categories WHERE id = NEW.category_id AND (user_id IS NULL OR user_id = NEW.user_id)) THEN
    RAISE EXCEPTION 'Category not found' USING ERRCODE = 'BB400';
  END IF;
  IF NEW.salary_id IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM public.salaries WHERE id = NEW.salary_id AND user_id = NEW.user_id) THEN
    RAISE EXCEPTION 'Salary not found' USING ERRCODE = 'BB400';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS check_recurring_refs_trigger ON public.recurring_transactions;
CREATE TRIGGER check_recurring_refs_trigger
  BEFORE INSERT OR UPDATE OF user_id, wallet_id, to_wallet_id, category_id, salary_id
  ON public.recurring_transactions
  FOR EACH ROW EXECUTE FUNCTION public.check_recurring_refs();

-- ------------------------------------------------------------------
-- 2. transactions.recurring_id: one transaction per rule and day
-- ------------------------------------------------------------------

ALTER TABLE public.transactions ADD COLUMN IF NOT EXISTS recurring_id uuid;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'transactions_recurring_id_fkey') THEN
    ALTER TABLE public.transactions
      ADD CONSTRAINT transactions_recurring_id_fkey FOREIGN KEY (recurring_id)
      REFERENCES public.recurring_transactions (id) ON DELETE SET NULL;
  END IF;
  -- NULLs are distinct: ordinary transactions are not affected
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'transactions_recurring_date_key') THEN
    ALTER TABLE public.transactions
      ADD CONSTRAINT transactions_recurring_date_key UNIQUE (recurring_id, date);
  END IF;
END;
$$;

-- recurring_id must be one of the user's own rules (so nobody can block
-- another user's rule through the unique key)
CREATE OR REPLACE FUNCTION public.check_transaction_recurring()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT EXISTS (
       SELECT 1 FROM public.recurring_transactions
       WHERE id = NEW.recurring_id AND user_id = NEW.user_id) THEN
    RAISE EXCEPTION 'Repeating rule not found' USING ERRCODE = 'BB400';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS check_transaction_recurring_trigger ON public.transactions;
CREATE TRIGGER check_transaction_recurring_trigger
  BEFORE INSERT OR UPDATE OF recurring_id, user_id ON public.transactions
  FOR EACH ROW
  WHEN (NEW.recurring_id IS NOT NULL)
  EXECUTE FUNCTION public.check_transaction_recurring();

COMMIT;

-- ------------------------------------------------------------------
-- CHECK after running (expected results in comments)
-- ------------------------------------------------------------------
-- SELECT count(*) FROM public.recurring_transactions;                        -- 0
-- SELECT relrowsecurity FROM pg_class WHERE relname = 'recurring_transactions'; -- true
-- SELECT count(*) FROM pg_policy WHERE polrelid = 'public.recurring_transactions'::regclass; -- 4
-- SELECT conname FROM pg_constraint
--   WHERE conname IN ('transactions_recurring_id_fkey', 'transactions_recurring_date_key'); -- 2 rows
-- SELECT tgname FROM pg_trigger
--   WHERE tgname IN ('check_recurring_refs_trigger', 'check_transaction_recurring_trigger'); -- 2 rows
