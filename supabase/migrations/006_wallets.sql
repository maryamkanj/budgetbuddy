-- ============================================================
-- 006_wallets.sql  (wallets, income, transfers, salary payments)
-- ============================================================
-- Every pot of money (salary, cash, savings, investment) becomes a wallet.
-- Balance = opening_balance + income + transfers in - spending - transfers out,
-- always computed on read (get_wallet_balances), never stored.
--
--   Spending : money leaves wallet_id
--   Income   : money enters wallet_id (salary payments set salary_id)
--   Saving   : a transfer from wallet_id to to_wallet_id; to_amount is what
--              arrives, in the target wallet's currency (= amount when the
--              currencies match); exchange_rate is stored for USD <-> LBP.
--
-- RUN ORDER: 006a_income_type.sql first (separately), then this file.
-- BEFORE RUNNING: back up (Dashboard > Database > Backups) and run the
-- PREVIEW query below to see what the backfill will touch.
--
-- Idempotent: safe to run more than once. Runs in one transaction; if any
-- step fails nothing changes.
--
-- Compatibility: the app version deployed today sends transactions without a
-- wallet. The trigger then picks the user's default wallet for that currency
-- (creating "Main (USD)" / "Savings (USD)" etc. when needed), so the live app
-- keeps working between running this SQL and deploying the new code.
--
-- Side effects: the backfill UPDATEs fire the updated_at triggers, so every
-- existing transaction and salary gets updated_at = now() once.
--
-- Wallet foreign keys use NO ACTION (not RESTRICT): the check runs at the end
-- of the statement, so deleting a user (which cascades to wallets and
-- transactions together) still works, while deleting a wallet that is in use
-- is rejected (same approach as categories in 004).
--
-- Business-rule errors raised here use SQLSTATE 'BB400'; the app shows their
-- message as is (they are fixed texts with no data in them).
--
-- ROLLBACK (manual, loses wallet data; run in one go):
--   DROP TRIGGER IF EXISTS trg_transactions_wallet ON public.transactions;
--   DROP TRIGGER IF EXISTS trg_salaries_wallet ON public.salaries;
--   ALTER TABLE public.transactions DROP CONSTRAINT IF EXISTS transactions_transfer_shape,
--     DROP CONSTRAINT IF EXISTS transactions_salary_is_income,
--     DROP COLUMN IF EXISTS wallet_id, DROP COLUMN IF EXISTS to_wallet_id,
--     DROP COLUMN IF EXISTS to_amount, DROP COLUMN IF EXISTS exchange_rate,
--     DROP COLUMN IF EXISTS salary_id;
--   ALTER TABLE public.salaries DROP COLUMN IF EXISTS wallet_id, DROP COLUMN IF EXISTS pay_day;
--   DROP TABLE IF EXISTS public.wallets;
--   (Income rows, if any were created, must be deleted first; the enum value stays.)
-- ============================================================

-- ------------------------------------------------------------
-- PREVIEW (run on its own first; read-only). What the backfill will touch:
--
-- SELECT
--   (SELECT count(*) FROM public.salaries)                          AS salary_wallets_to_create,
--   (SELECT count(*) FROM public.transactions WHERE type = 'Spending') AS spending_rows_to_move,
--   (SELECT count(*) FROM public.transactions WHERE type = 'Saving')   AS saving_rows_to_move,
--   (SELECT count(*) FROM (
--      SELECT DISTINCT t.user_id, t.currency FROM public.transactions t
--      WHERE NOT EXISTS (SELECT 1 FROM public.salaries s
--                        WHERE s.user_id = t.user_id AND s.currency = t.currency)) x
--   )                                                                 AS main_wallets_to_create,
--   (SELECT count(*) FROM (
--      SELECT DISTINCT user_id, currency FROM public.transactions WHERE type = 'Saving') x
--   )                                                                 AS savings_wallets_to_create,
--   (SELECT count(DISTINCT user_id) FROM public.transactions)         AS users_with_transactions;
-- ------------------------------------------------------------

BEGIN;

-- 0) 006a must have been run ---------------------------------
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid
    WHERE t.typname = 'transaction_type' AND e.enumlabel = 'Income'
  ) THEN
    RAISE EXCEPTION 'Run 006a_income_type.sql first';
  END IF;
END $$;

-- 1) wallets ---------------------------------------------------
CREATE TABLE IF NOT EXISTS public.wallets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 50 AND name = btrim(name)),
  kind text NOT NULL CHECK (kind IN ('cash', 'salary', 'savings', 'investment')),
  currency public.currency_type NOT NULL,
  opening_balance numeric(16,2) NOT NULL DEFAULT 0
    CHECK (opening_balance BETWEEN -1000000000000 AND 1000000000000),
  -- Created by this migration or as a default by the transactions trigger.
  -- Does not count toward the plan's wallet limit. Users cannot set it.
  system_created boolean NOT NULL DEFAULT false,
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- One name per user among wallets in use (archived ones free the name), case-insensitive
CREATE UNIQUE INDEX IF NOT EXISTS wallets_user_name_active_key
  ON public.wallets (user_id, lower(name)) WHERE archived_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_wallets_user_created ON public.wallets (user_id, created_at);

ALTER TABLE public.wallets ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "wallets_select_own" ON public.wallets;
CREATE POLICY "wallets_select_own" ON public.wallets
  FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS "wallets_insert_own" ON public.wallets;
CREATE POLICY "wallets_insert_own" ON public.wallets
  FOR INSERT TO authenticated WITH CHECK (user_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS "wallets_update_own" ON public.wallets;
CREATE POLICY "wallets_update_own" ON public.wallets
  FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS "wallets_delete_own" ON public.wallets;
CREATE POLICY "wallets_delete_own" ON public.wallets
  FOR DELETE TO authenticated USING (user_id = (SELECT auth.uid()));

REVOKE ALL ON TABLE public.wallets FROM anon;
REVOKE TRUNCATE, REFERENCES, TRIGGER ON TABLE public.wallets FROM authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.wallets TO authenticated;

DROP TRIGGER IF EXISTS update_wallets_updated_at ON public.wallets;
CREATE TRIGGER update_wallets_updated_at
  BEFORE UPDATE ON public.wallets
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 2) Plan limits: wallets Free 3, Pro/Business unlimited ------
-- Keep in step with src/lib/config/plans.ts.
CREATE OR REPLACE FUNCTION public.plan_limit(p_tier public.subscription_tier, p_resource text)
RETURNS integer
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE p_tier
    WHEN 'Free' THEN CASE p_resource
      WHEN 'transactions' THEN 200 WHEN 'goals' THEN 10 WHEN 'salaries' THEN 2 WHEN 'wallets' THEN 3 END
    WHEN 'Pro' THEN CASE p_resource WHEN 'salaries' THEN 5 END
    ELSE NULL
  END;
$$;

-- Wallet rules: system_created cannot be forged, the limit counts wallets in
-- use that the user created (on insert and on un-archive), and the currency
-- cannot change once transactions or a salary use the wallet.
CREATE OR REPLACE FUNCTION public.enforce_wallet_rules()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_trusted boolean := public.is_trusted_context();
  v_check_limit boolean := false;
  v_limit integer;
  v_count integer;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NOT v_trusted THEN
      -- Only default wallets made by the transactions trigger (a nested
      -- trigger, depth 2) may be system rows; a direct insert is depth 1.
      IF pg_trigger_depth() < 2 THEN
        NEW.system_created := false;
      END IF;
      NEW.archived_at := NULL;
      NEW.created_at := now();
    END IF;
    v_check_limit := NOT NEW.system_created;
  ELSE
    IF NOT v_trusted THEN
      NEW.system_created := OLD.system_created;
      NEW.created_at := OLD.created_at;
    END IF;
    IF NEW.currency IS DISTINCT FROM OLD.currency AND (
         EXISTS (SELECT 1 FROM public.transactions t WHERE t.wallet_id = OLD.id OR t.to_wallet_id = OLD.id)
      OR EXISTS (SELECT 1 FROM public.salaries s WHERE s.wallet_id = OLD.id)) THEN
      RAISE EXCEPTION 'The currency of a wallet in use cannot change' USING ERRCODE = 'BB400';
    END IF;
    -- Un-archiving brings a wallet back into use: it then counts like any other.
    IF OLD.archived_at IS NOT NULL AND NEW.archived_at IS NULL THEN
      IF NOT v_trusted THEN
        NEW.system_created := false;
      END IF;
      v_check_limit := NOT NEW.system_created;
    END IF;
  END IF;

  IF v_check_limit AND NOT v_trusted THEN
    v_limit := public.plan_limit(public.user_tier(NEW.user_id), 'wallets');
    IF v_limit IS NOT NULL THEN
      PERFORM pg_advisory_xact_lock(hashtextextended(NEW.user_id::text || ':wallets', 0));
      SELECT count(*) INTO v_count FROM public.wallets
       WHERE user_id = NEW.user_id
         AND archived_at IS NULL
         AND NOT system_created
         AND id <> NEW.id;
      IF v_count >= v_limit THEN
        RAISE EXCEPTION 'You have reached your plan''s wallet limit. Archive a wallet or upgrade your plan.'
          USING ERRCODE = 'BB400';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS enforce_wallet_rules_trigger ON public.wallets;
CREATE TRIGGER enforce_wallet_rules_trigger
  BEFORE INSERT OR UPDATE ON public.wallets
  FOR EACH ROW EXECUTE FUNCTION public.enforce_wallet_rules();

-- 3) Default wallet for a user and currency --------------------
-- p_savings = false: oldest salary wallet, else oldest cash wallet, else a new
--                    "Main (<currency>)" cash wallet.
-- p_savings = true : oldest savings wallet, else oldest investment wallet, else
--                    a new "Savings (<currency>)" savings wallet.
-- Runs with the caller's rights: a user only ever sees or creates their own.
-- Mirrored by defaultWalletFor() in src/lib/utils/wallets.ts.
CREATE OR REPLACE FUNCTION public.default_wallet_id(
  p_user uuid,
  p_currency public.currency_type,
  p_savings boolean
)
RETURNS uuid
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_id uuid;
  v_base text;
  v_name text;
  v_n integer := 1;
BEGIN
  -- Two parallel first transactions must not both create "Main (USD)".
  PERFORM pg_advisory_xact_lock(hashtextextended(p_user::text || ':default_wallet', 0));

  SELECT w.id INTO v_id
  FROM public.wallets w
  WHERE w.user_id = p_user
    AND w.currency = p_currency
    AND w.archived_at IS NULL
    AND w.kind = ANY (CASE WHEN p_savings THEN ARRAY['savings', 'investment'] ELSE ARRAY['salary', 'cash'] END)
  ORDER BY (w.kind = CASE WHEN p_savings THEN 'savings' ELSE 'salary' END) DESC, w.created_at, w.id
  LIMIT 1;

  IF v_id IS NOT NULL THEN
    RETURN v_id;
  END IF;

  v_base := CASE WHEN p_savings THEN 'Savings' ELSE 'Main' END || ' (' || p_currency::text || ')';
  v_name := v_base;
  WHILE EXISTS (
    SELECT 1 FROM public.wallets
    WHERE user_id = p_user AND archived_at IS NULL AND lower(name) = lower(v_name)
  ) LOOP
    v_n := v_n + 1;
    v_name := v_base || ' ' || v_n;
  END LOOP;

  INSERT INTO public.wallets (user_id, name, kind, currency, system_created)
  VALUES (p_user, v_name, CASE WHEN p_savings THEN 'savings' ELSE 'cash' END, p_currency, true)
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.default_wallet_id(uuid, public.currency_type, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.default_wallet_id(uuid, public.currency_type, boolean) FROM anon;
-- The transactions trigger runs with the caller's rights, so every role that
-- writes transactions needs this (service_role: admin scripts and e2e tests).
GRANT EXECUTE ON FUNCTION public.default_wallet_id(uuid, public.currency_type, boolean) TO authenticated, service_role;

-- 4) New columns ------------------------------------------------
ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS wallet_id uuid,
  ADD COLUMN IF NOT EXISTS to_wallet_id uuid,
  ADD COLUMN IF NOT EXISTS to_amount numeric(16,2),
  ADD COLUMN IF NOT EXISTS exchange_rate numeric(18,6),
  ADD COLUMN IF NOT EXISTS salary_id uuid;

ALTER TABLE public.salaries
  ADD COLUMN IF NOT EXISTS wallet_id uuid,
  ADD COLUMN IF NOT EXISTS pay_day smallint;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'transactions_wallet_id_fkey') THEN
    ALTER TABLE public.transactions ADD CONSTRAINT transactions_wallet_id_fkey
      FOREIGN KEY (wallet_id) REFERENCES public.wallets(id) ON DELETE NO ACTION;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'transactions_to_wallet_id_fkey') THEN
    ALTER TABLE public.transactions ADD CONSTRAINT transactions_to_wallet_id_fkey
      FOREIGN KEY (to_wallet_id) REFERENCES public.wallets(id) ON DELETE NO ACTION;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'transactions_salary_id_fkey') THEN
    ALTER TABLE public.transactions ADD CONSTRAINT transactions_salary_id_fkey
      FOREIGN KEY (salary_id) REFERENCES public.salaries(id) ON DELETE SET NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'transactions_to_amount_positive') THEN
    ALTER TABLE public.transactions ADD CONSTRAINT transactions_to_amount_positive
      CHECK (to_amount IS NULL OR to_amount > 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'transactions_exchange_rate_positive') THEN
    ALTER TABLE public.transactions ADD CONSTRAINT transactions_exchange_rate_positive
      CHECK (exchange_rate IS NULL OR exchange_rate > 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'salaries_wallet_id_fkey') THEN
    ALTER TABLE public.salaries ADD CONSTRAINT salaries_wallet_id_fkey
      FOREIGN KEY (wallet_id) REFERENCES public.wallets(id) ON DELETE NO ACTION;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'salaries_pay_day_range') THEN
    ALTER TABLE public.salaries ADD CONSTRAINT salaries_pay_day_range
      CHECK (pay_day IS NULL OR pay_day BETWEEN 1 AND 31);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_transactions_wallet ON public.transactions (wallet_id, date);
CREATE INDEX IF NOT EXISTS idx_transactions_to_wallet ON public.transactions (to_wallet_id, date)
  WHERE to_wallet_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_transactions_salary ON public.transactions (salary_id, date)
  WHERE salary_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_salaries_wallet ON public.salaries (wallet_id)
  WHERE wallet_id IS NOT NULL;

-- 5) Income categories ----------------------------------------
ALTER TABLE public.categories DROP CONSTRAINT IF EXISTS categories_kind_check;
ALTER TABLE public.categories ADD CONSTRAINT categories_kind_check
  CHECK (kind IN ('expense', 'saving', 'allocation', 'income'));

INSERT INTO public.categories (user_id, name, kind)
SELECT NULL, n, 'income' FROM unnest(ARRAY['Salary', 'Bonus', 'Freelance', 'Gift', 'Other']) AS n
ON CONFLICT DO NOTHING;

-- Category trigger from 004: Income -> income, plus a fast path so updates
-- that do not touch the category (e.g. salary_id set to NULL when a salary is
-- deleted) never re-validate it.
CREATE OR REPLACE FUNCTION public.sync_transaction_category()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  c_user uuid;
  c_name text;
  c_kind text;
  v_label text;
  v_id uuid;
  -- Computed up front: a CASE inside an IF condition breaks the PL/pgSQL parser
  v_kind text := CASE NEW.type WHEN 'Spending' THEN 'expense' WHEN 'Income' THEN 'income' ELSE 'saving' END;
BEGIN
  IF TG_OP = 'UPDATE'
     AND NEW.category_id IS NOT DISTINCT FROM OLD.category_id
     AND NEW.category IS NOT DISTINCT FROM OLD.category
     AND NEW.user_category IS NOT DISTINCT FROM OLD.user_category
     AND NEW.type IS NOT DISTINCT FROM OLD.type THEN
    RETURN NEW;
  END IF;

  -- Backward compatibility for clients that still send only the legacy columns
  IF NEW.category_id IS NULL
     OR (TG_OP = 'UPDATE'
         AND NEW.category_id IS NOT DISTINCT FROM OLD.category_id
         AND (NEW.category IS DISTINCT FROM OLD.category
              OR NEW.user_category IS DISTINCT FROM OLD.user_category)) THEN
    v_label := CASE
      WHEN NEW.category = 'Other' AND NULLIF(btrim(NEW.user_category), '') IS NOT NULL
        THEN btrim(left(btrim(NEW.user_category), 50))
      ELSE COALESCE(NEW.category::text, 'Other')
    END;
    SELECT c.id INTO v_id
    FROM public.categories c
    WHERE (c.user_id IS NULL OR c.user_id = NEW.user_id)
      AND c.kind = v_kind
      AND lower(c.name) = lower(v_label)
    ORDER BY c.user_id NULLS FIRST
    LIMIT 1;
    NEW.category_id := v_id;
  END IF;

  SELECT user_id, name, kind INTO c_user, c_name, c_kind
  FROM public.categories WHERE id = NEW.category_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invalid category' USING ERRCODE = '23503';
  END IF;
  IF c_user IS NOT NULL AND c_user <> NEW.user_id THEN
    RAISE EXCEPTION 'Category belongs to another user' USING ERRCODE = '42501';
  END IF;
  IF c_kind <> v_kind THEN
    RAISE EXCEPTION 'Category kind does not match transaction type' USING ERRCODE = '23514';
  END IF;

  IF c_name = ANY (enum_range(NULL::public.transaction_category)::text[]) THEN
    NEW.category := c_name::public.transaction_category;
    NEW.user_category := NULL;
  ELSE
    NEW.category := 'Other';
    NEW.user_category := c_name;
  END IF;
  RETURN NEW;
END;
$$;

-- 6) Backfill ----------------------------------------------------
-- 6a) One salary wallet per salary, named after it (suffix " 2" on a clash).
--     created_at = the salary's, so "oldest salary wallet" follows salary age.
DO $$
DECLARE
  s record;
  v_base text;
  v_name text;
  v_n integer;
  v_wallet uuid;
BEGIN
  FOR s IN
    SELECT id, user_id, currency, created_at,
           COALESCE(NULLIF(btrim(left(btrim(salary_name), 45)), ''), 'Salary') AS label
    FROM public.salaries
    WHERE wallet_id IS NULL
    ORDER BY user_id, created_at, id
  LOOP
    v_base := s.label;
    v_name := v_base;
    v_n := 1;
    WHILE EXISTS (
      SELECT 1 FROM public.wallets
      WHERE user_id = s.user_id AND archived_at IS NULL AND lower(name) = lower(v_name)
    ) LOOP
      v_n := v_n + 1;
      v_name := v_base || ' ' || v_n;
    END LOOP;

    INSERT INTO public.wallets (user_id, name, kind, currency, system_created, created_at)
    VALUES (s.user_id, v_name, 'salary', s.currency, true, COALESCE(s.created_at, now()))
    RETURNING id INTO v_wallet;

    UPDATE public.salaries SET wallet_id = v_wallet WHERE id = s.id;
  END LOOP;
END $$;

-- 6b) Spending -> oldest salary wallet in that currency, else "Main (<cur>)".
--     Saving   -> same source, destination "Savings (<cur>)", to_amount = amount.
DO $$
DECLARE
  r record;
  v_from uuid;
  v_to uuid;
BEGIN
  FOR r IN
    SELECT DISTINCT user_id, currency FROM public.transactions WHERE wallet_id IS NULL
  LOOP
    v_from := public.default_wallet_id(r.user_id, r.currency, false);

    UPDATE public.transactions
       SET wallet_id = v_from
     WHERE user_id = r.user_id AND currency = r.currency AND wallet_id IS NULL
       AND type <> 'Saving';

    IF EXISTS (
      SELECT 1 FROM public.transactions
      WHERE user_id = r.user_id AND currency = r.currency AND wallet_id IS NULL AND type = 'Saving'
    ) THEN
      v_to := public.default_wallet_id(r.user_id, r.currency, true);
      UPDATE public.transactions
         SET wallet_id = v_from, to_wallet_id = v_to, to_amount = amount, exchange_rate = NULL
       WHERE user_id = r.user_id AND currency = r.currency AND wallet_id IS NULL
         AND type = 'Saving';
    END IF;
  END LOOP;
END $$;

-- 6c) Fails (and rolls everything back) if a row was missed
ALTER TABLE public.transactions ALTER COLUMN wallet_id SET NOT NULL;

-- Shape rules as constraints too (the trigger below gives the friendly errors)
ALTER TABLE public.transactions DROP CONSTRAINT IF EXISTS transactions_transfer_shape;
ALTER TABLE public.transactions ADD CONSTRAINT transactions_transfer_shape CHECK (
  (type = 'Saving' AND to_wallet_id IS NOT NULL AND to_amount IS NOT NULL AND to_wallet_id <> wallet_id)
  OR (type <> 'Saving' AND to_wallet_id IS NULL AND to_amount IS NULL AND exchange_rate IS NULL)
);
ALTER TABLE public.transactions DROP CONSTRAINT IF EXISTS transactions_salary_is_income;
ALTER TABLE public.transactions ADD CONSTRAINT transactions_salary_is_income
  CHECK (salary_id IS NULL OR type = 'Income');

-- 7) Transaction wallet rules ------------------------------------
CREATE OR REPLACE FUNCTION public.apply_transaction_wallet_rules()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_legacy boolean;
  v_wallet_changed boolean;
  v_to_changed boolean;
  w_user uuid;
  w_currency public.currency_type;
  w_archived timestamptz;
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_wallet_changed := true;
    v_to_changed := true;
    -- A client that knows nothing about wallets (the app before step 28)
    v_legacy := NEW.wallet_id IS NULL AND NEW.to_wallet_id IS NULL;
  ELSE
    v_wallet_changed := NEW.wallet_id IS DISTINCT FROM OLD.wallet_id;
    v_to_changed := NEW.to_wallet_id IS DISTINCT FROM OLD.to_wallet_id;

    -- Fast path: nothing wallet-related changed (e.g. a note edit, or salary_id
    -- set to NULL by a salary deletion). Only a new salary link needs a check.
    IF NOT v_wallet_changed AND NOT v_to_changed
       AND NEW.currency IS NOT DISTINCT FROM OLD.currency
       AND NEW.type IS NOT DISTINCT FROM OLD.type
       AND NEW.amount IS NOT DISTINCT FROM OLD.amount
       AND NEW.to_amount IS NOT DISTINCT FROM OLD.to_amount
       AND NEW.exchange_rate IS NOT DISTINCT FROM OLD.exchange_rate
       AND (NEW.salary_id IS NULL OR NEW.salary_id IS NOT DISTINCT FROM OLD.salary_id) THEN
      RETURN NEW;
    END IF;

    -- An old client changed currency or type without touching the wallets
    v_legacy := NOT v_wallet_changed AND NOT v_to_changed
                AND (NEW.currency IS DISTINCT FROM OLD.currency OR NEW.type IS DISTINCT FROM OLD.type);
  END IF;

  IF v_legacy THEN
    IF NEW.type <> 'Saving' THEN
      NEW.to_wallet_id := NULL;
    END IF;
    IF NEW.wallet_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM public.wallets WHERE id = NEW.wallet_id AND currency = NEW.currency
    ) THEN
      NEW.wallet_id := public.default_wallet_id(NEW.user_id, NEW.currency, false);
      v_wallet_changed := true;
    END IF;
    IF NEW.type = 'Saving' AND (NEW.to_wallet_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM public.wallets WHERE id = NEW.to_wallet_id AND currency = NEW.currency
    )) THEN
      NEW.to_wallet_id := public.default_wallet_id(NEW.user_id, NEW.currency, true);
      v_to_changed := true;
    END IF;
    NEW.to_amount := NULL;  -- same currency: set to amount below
  END IF;

  -- Source wallet
  IF NEW.wallet_id IS NULL THEN
    RAISE EXCEPTION 'Choose a wallet' USING ERRCODE = 'BB400';
  END IF;
  SELECT user_id, currency, archived_at INTO w_user, w_currency, w_archived
  FROM public.wallets WHERE id = NEW.wallet_id;
  IF NOT FOUND OR w_user <> NEW.user_id THEN
    RAISE EXCEPTION 'Wallet not found' USING ERRCODE = 'BB400';
  END IF;
  IF v_wallet_changed AND w_archived IS NOT NULL THEN
    RAISE EXCEPTION 'This wallet is archived' USING ERRCODE = 'BB400';
  END IF;
  IF w_currency <> NEW.currency THEN
    RAISE EXCEPTION 'The currency must match the wallet''s currency' USING ERRCODE = 'BB400';
  END IF;

  IF NEW.type = 'Saving' THEN
    IF NEW.to_wallet_id IS NULL THEN
      RAISE EXCEPTION 'Choose the wallet the money goes to' USING ERRCODE = 'BB400';
    END IF;
    IF NEW.to_wallet_id = NEW.wallet_id THEN
      RAISE EXCEPTION 'Choose two different wallets' USING ERRCODE = 'BB400';
    END IF;
    SELECT user_id, currency, archived_at INTO w_user, w_currency, w_archived
    FROM public.wallets WHERE id = NEW.to_wallet_id;
    IF NOT FOUND OR w_user <> NEW.user_id THEN
      RAISE EXCEPTION 'Wallet not found' USING ERRCODE = 'BB400';
    END IF;
    IF v_to_changed AND w_archived IS NOT NULL THEN
      RAISE EXCEPTION 'This wallet is archived' USING ERRCODE = 'BB400';
    END IF;
    IF w_currency = NEW.currency THEN
      NEW.to_amount := NEW.amount;
      NEW.exchange_rate := NULL;
    ELSE
      IF NEW.to_amount IS NULL THEN
        RAISE EXCEPTION 'Enter the amount received' USING ERRCODE = 'BB400';
      END IF;
      -- Stored as LBP per 1 USD, whichever way the money moved
      NEW.exchange_rate := round(
        CASE WHEN NEW.currency = 'USD' THEN NEW.to_amount / NEW.amount ELSE NEW.amount / NEW.to_amount END, 6);
    END IF;
  ELSE
    IF NEW.to_wallet_id IS NOT NULL THEN
      RAISE EXCEPTION 'Only a saving moves money to another wallet' USING ERRCODE = 'BB400';
    END IF;
    NEW.to_amount := NULL;
    NEW.exchange_rate := NULL;
  END IF;

  -- Salary payments
  IF NEW.salary_id IS NOT NULL THEN
    IF NEW.type <> 'Income' THEN
      RAISE EXCEPTION 'Only income can be linked to a salary' USING ERRCODE = 'BB400';
    END IF;
    IF TG_OP = 'INSERT' OR NEW.salary_id IS DISTINCT FROM OLD.salary_id THEN
      IF NOT EXISTS (SELECT 1 FROM public.salaries WHERE id = NEW.salary_id AND user_id = NEW.user_id) THEN
        RAISE EXCEPTION 'Salary not found' USING ERRCODE = 'BB400';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_transactions_wallet ON public.transactions;
CREATE TRIGGER trg_transactions_wallet
  BEFORE INSERT OR UPDATE ON public.transactions
  FOR EACH ROW EXECUTE FUNCTION public.apply_transaction_wallet_rules();

-- 8) Salary wallet rules -----------------------------------------
-- The wallet must be the user's, in use, and in the salary's currency. When an
-- old client changes only the salary's currency, the link is dropped (past
-- payments stay in the old wallet; a new wallet is chosen in the app).
CREATE OR REPLACE FUNCTION public.enforce_salary_wallet()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  w_user uuid;
  w_currency public.currency_type;
  w_archived timestamptz;
BEGIN
  IF NEW.wallet_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT user_id, currency, archived_at INTO w_user, w_currency, w_archived
  FROM public.wallets WHERE id = NEW.wallet_id;

  IF TG_OP = 'UPDATE' AND NEW.wallet_id IS NOT DISTINCT FROM OLD.wallet_id THEN
    IF NEW.currency IS DISTINCT FROM OLD.currency AND w_currency IS DISTINCT FROM NEW.currency THEN
      NEW.wallet_id := NULL;
    END IF;
    RETURN NEW;
  END IF;

  IF NOT FOUND OR w_user <> NEW.user_id THEN
    RAISE EXCEPTION 'Wallet not found' USING ERRCODE = 'BB400';
  END IF;
  IF w_archived IS NOT NULL THEN
    RAISE EXCEPTION 'This wallet is archived' USING ERRCODE = 'BB400';
  END IF;
  IF w_currency <> NEW.currency THEN
    RAISE EXCEPTION 'The salary and its wallet must use the same currency' USING ERRCODE = 'BB400';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_salaries_wallet ON public.salaries;
CREATE TRIGGER trg_salaries_wallet
  BEFORE INSERT OR UPDATE OF wallet_id, currency ON public.salaries
  FOR EACH ROW EXECUTE FUNCTION public.enforce_salary_wallet();

-- 9) Balances ----------------------------------------------------
-- One row per wallet of the caller (archived included).
-- Mirrored by computeWalletBalances() in src/lib/utils/wallets.ts.
CREATE OR REPLACE FUNCTION public.get_wallet_balances()
RETURNS TABLE (wallet_id uuid, balance numeric)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
  WITH flows AS (
    SELECT t.wallet_id AS wid,
           CASE WHEN t.type = 'Income' THEN t.amount ELSE -t.amount END AS delta
    FROM public.transactions t
    WHERE t.user_id = auth.uid()
    UNION ALL
    SELECT t.to_wallet_id, t.to_amount
    FROM public.transactions t
    WHERE t.user_id = auth.uid() AND t.to_wallet_id IS NOT NULL
  )
  SELECT w.id, w.opening_balance + COALESCE(SUM(f.delta), 0)
  FROM public.wallets w
  LEFT JOIN flows f ON f.wid = w.id
  WHERE w.user_id = auth.uid()
  GROUP BY w.id, w.opening_balance, w.created_at
  ORDER BY w.created_at, w.id;
$$;

REVOKE ALL ON FUNCTION public.get_wallet_balances() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_wallet_balances() FROM anon;
GRANT EXECUTE ON FUNCTION public.get_wallet_balances() TO authenticated;

-- Money in and out of one wallet over an inclusive date range.
CREATE OR REPLACE FUNCTION public.get_wallet_flow(p_wallet uuid, p_from date, p_to date)
RETURNS TABLE (income numeric, spending numeric, transfers_in numeric, transfers_out numeric)
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;
  IF p_from IS NULL OR p_to IS NULL OR p_from > p_to THEN
    RAISE EXCEPTION 'Invalid date range' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.wallets w WHERE w.id = p_wallet AND w.user_id = auth.uid()) THEN
    RAISE EXCEPTION 'Wallet not found' USING ERRCODE = 'BB400';
  END IF;

  RETURN QUERY
  SELECT
    COALESCE(SUM(t.amount) FILTER (WHERE t.wallet_id = p_wallet AND t.type = 'Income'), 0)::numeric,
    COALESCE(SUM(t.amount) FILTER (WHERE t.wallet_id = p_wallet AND t.type = 'Spending'), 0)::numeric,
    COALESCE(SUM(t.to_amount) FILTER (WHERE t.to_wallet_id = p_wallet), 0)::numeric,
    COALESCE(SUM(t.amount) FILTER (WHERE t.wallet_id = p_wallet AND t.type = 'Saving'), 0)::numeric
  FROM public.transactions t
  WHERE t.user_id = auth.uid()
    AND (t.wallet_id = p_wallet OR t.to_wallet_id = p_wallet)
    AND t.date >= p_from
    AND t.date <= p_to;
END;
$$;

REVOKE ALL ON FUNCTION public.get_wallet_flow(uuid, date, date) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_wallet_flow(uuid, date, date) FROM anon;
GRANT EXECUTE ON FUNCTION public.get_wallet_flow(uuid, date, date) TO authenticated;

-- get_transaction_aggregates (004) needs no change: Income rows come back with
-- type 'Income', and the app only reads the Spending and Saving rows.

COMMIT;

-- ------------------------------------------------------------
-- VERIFY (run after; each should match the comment):
--
-- SELECT count(*) FROM public.transactions WHERE wallet_id IS NULL;                  -- 0
-- SELECT count(*) FROM public.transactions
--  WHERE type = 'Saving' AND (to_wallet_id IS NULL OR to_amount IS NULL);           -- 0
-- SELECT count(*) FROM public.transactions t JOIN public.wallets w ON w.id = t.wallet_id
--  WHERE w.currency <> t.currency OR w.user_id <> t.user_id;                          -- 0
-- SELECT count(*) FROM public.salaries WHERE wallet_id IS NULL;                      -- 0
-- SELECT kind, count(*) FROM public.wallets GROUP BY 1 ORDER BY 1;                   -- wallets per kind
-- SELECT count(*) FROM public.categories WHERE user_id IS NULL AND kind = 'income';  -- 5
-- SELECT policyname, cmd FROM pg_policies WHERE tablename = 'wallets' ORDER BY 1;    -- 4 rows
-- SELECT tgname FROM pg_trigger WHERE tgrelid = 'public.transactions'::regclass
--  AND NOT tgisinternal ORDER BY 1;         -- includes trg_transactions_wallet
-- SELECT proname, prosecdef FROM pg_proc
--  WHERE proname IN ('get_wallet_balances', 'get_wallet_flow', 'default_wallet_id'); -- prosecdef = false
-- ------------------------------------------------------------
