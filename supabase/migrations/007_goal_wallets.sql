-- ============================================================
-- 007_goal_wallets.sql  (goals funded by a wallet, step 33)
-- ============================================================
-- A goal can be linked to a wallet of the same currency. Its progress
-- (current_amount) is then the wallet's balance; without a wallet it stays
-- manual, as today.
--
-- Where the linked progress is computed: in the database, on write.
--   * goals.current_amount of a linked goal is kept equal to the wallet
--     balance by triggers: a BEFORE trigger on goals recomputes it on every
--     goal write, and AFTER triggers on transactions and wallets "touch" the
--     linked goals whenever a wallet's balance can change.
--   * derive_goal_status (005) then runs on the same write, so Completed
--     follows the computed progress with no second rule. Overdue stays
--     computed on read from the deadline, as today.
--   * Why not on read: goals are read in many places (goals page, dashboard,
--     reports, the data export, status counts). Keeping the stored row right
--     means every reader, present and future, gets the right number and
--     status without knowing about wallets, and there is still one status
--     rule. The cost is one small UPDATE per transaction write, only for
--     goals linked to the wallets it touches (indexed).
--   * The wallet balance itself is still never stored on wallets: the copy
--     lives on the goal only, and is recomputed from the transactions.
--
-- Rules (SQLSTATE 'BB400', shown to the user as is):
--   * the wallet must be the user's and in the goal's currency;
--   * a goal cannot be newly linked to an archived wallet;
--   * a wallet with linked goals cannot change currency;
--   * deleting a wallet unlinks its goals (they keep the last amount).
-- Progress is clamped to 0 .. 9,999,999,999.99 (the column is DECIMAL(12,2)).
--
-- Idempotent: safe to run more than once. Runs in one transaction.
--
-- ROLLBACK (manual; linked goals keep their last amount as a manual one):
--   DROP TRIGGER IF EXISTS apply_goal_wallet_trigger ON public.goals;
--   DROP TRIGGER IF EXISTS trg_transactions_goal_sync ON public.transactions;
--   DROP TRIGGER IF EXISTS trg_wallets_goal_sync ON public.wallets;
--   DROP TRIGGER IF EXISTS trg_wallets_goal_currency ON public.wallets;
--   DROP FUNCTION IF EXISTS public.apply_goal_wallet();
--   DROP FUNCTION IF EXISTS public.sync_goals_from_transactions();
--   DROP FUNCTION IF EXISTS public.sync_goals_from_wallet();
--   DROP FUNCTION IF EXISTS public.keep_goal_wallet_currency();
--   DROP FUNCTION IF EXISTS public.wallet_balance(uuid);
--   ALTER TABLE public.goals DROP COLUMN IF EXISTS wallet_id;

BEGIN;

-- ------------------------------------------------------------------
-- 1. goals.wallet_id
-- ------------------------------------------------------------------

ALTER TABLE public.goals ADD COLUMN IF NOT EXISTS wallet_id uuid;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'goals_wallet_id_fkey') THEN
    ALTER TABLE public.goals
      ADD CONSTRAINT goals_wallet_id_fkey FOREIGN KEY (wallet_id)
      REFERENCES public.wallets (id) ON DELETE SET NULL;
  END IF;
END;
$$;

CREATE INDEX IF NOT EXISTS idx_goals_wallet ON public.goals (wallet_id) WHERE wallet_id IS NOT NULL;

-- ------------------------------------------------------------------
-- 2. Balance of one wallet (same formula as get_wallet_balances in 006)
-- ------------------------------------------------------------------
-- SECURITY INVOKER: RLS applies, so a user only ever sees their own wallet.

CREATE OR REPLACE FUNCTION public.wallet_balance(p_wallet uuid)
RETURNS numeric
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
  SELECT w.opening_balance
    + COALESCE((SELECT SUM(CASE WHEN t.type = 'Income' THEN t.amount ELSE -t.amount END)
                FROM public.transactions t WHERE t.wallet_id = w.id), 0)
    + COALESCE((SELECT SUM(t.to_amount)
                FROM public.transactions t WHERE t.to_wallet_id = w.id), 0)
  FROM public.wallets w
  WHERE w.id = p_wallet;
$$;

REVOKE ALL ON FUNCTION public.wallet_balance(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.wallet_balance(uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.wallet_balance(uuid) TO authenticated, service_role;

-- ------------------------------------------------------------------
-- 3. Goals: check the link and copy the balance into current_amount
-- ------------------------------------------------------------------
-- Named apply_* so it runs before derive_goal_status_trigger (triggers of
-- the same kind fire in name order): the status then sees the new amount.

CREATE OR REPLACE FUNCTION public.apply_goal_wallet()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_changed boolean;
  w_user uuid;
  w_currency public.currency_type;
  w_archived timestamptz;
BEGIN
  IF NEW.wallet_id IS NULL THEN
    RETURN NEW;  -- manual progress, as before
  END IF;

  v_changed := TG_OP = 'INSERT' OR NEW.wallet_id IS DISTINCT FROM OLD.wallet_id;

  SELECT user_id, currency, archived_at INTO w_user, w_currency, w_archived
  FROM public.wallets WHERE id = NEW.wallet_id;

  IF NOT FOUND THEN
    -- The wallet is going away in the same statement (e.g. an account being
    -- deleted): keep the row as it is instead of failing the delete.
    IF NOT v_changed THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'Wallet not found' USING ERRCODE = 'BB400';
  END IF;
  IF w_user <> NEW.user_id THEN
    RAISE EXCEPTION 'Wallet not found' USING ERRCODE = 'BB400';
  END IF;
  IF w_currency::text <> NEW.target_currency::text THEN
    RAISE EXCEPTION 'The goal and its wallet must use the same currency' USING ERRCODE = 'BB400';
  END IF;
  IF v_changed AND w_archived IS NOT NULL THEN
    RAISE EXCEPTION 'This wallet is archived' USING ERRCODE = 'BB400';
  END IF;

  NEW.current_amount := LEAST(GREATEST(COALESCE(public.wallet_balance(NEW.wallet_id), 0), 0), 9999999999.99);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS apply_goal_wallet_trigger ON public.goals;
CREATE TRIGGER apply_goal_wallet_trigger
  BEFORE INSERT OR UPDATE ON public.goals
  FOR EACH ROW EXECUTE FUNCTION public.apply_goal_wallet();

-- ------------------------------------------------------------------
-- 4. Transactions: refresh the goals linked to the wallets a row touches
-- ------------------------------------------------------------------
-- The no-op UPDATE fires apply_goal_wallet (new amount) and then
-- derive_goal_status (new status).

CREATE OR REPLACE FUNCTION public.sync_goals_from_transactions()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER  -- fires inside account deletion (auth role): see 007b
SET search_path = public, pg_temp
AS $$
DECLARE
  v_ids uuid[] := '{}';
BEGIN
  IF TG_OP = 'UPDATE'
     AND NEW.wallet_id IS NOT DISTINCT FROM OLD.wallet_id
     AND NEW.to_wallet_id IS NOT DISTINCT FROM OLD.to_wallet_id
     AND NEW.type IS NOT DISTINCT FROM OLD.type
     AND NEW.amount IS NOT DISTINCT FROM OLD.amount
     AND NEW.to_amount IS NOT DISTINCT FROM OLD.to_amount THEN
    RETURN NULL;  -- e.g. a note edit: no balance changed
  END IF;

  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    v_ids := v_ids || ARRAY[NEW.wallet_id, NEW.to_wallet_id];
  END IF;
  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    v_ids := v_ids || ARRAY[OLD.wallet_id, OLD.to_wallet_id];
  END IF;

  UPDATE public.goals g
  SET current_amount = g.current_amount
  WHERE g.wallet_id = ANY (v_ids)
    AND EXISTS (SELECT 1 FROM public.wallets w WHERE w.id = g.wallet_id);
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_transactions_goal_sync ON public.transactions;
CREATE TRIGGER trg_transactions_goal_sync
  AFTER INSERT OR UPDATE OR DELETE ON public.transactions
  FOR EACH ROW EXECUTE FUNCTION public.sync_goals_from_transactions();

-- ------------------------------------------------------------------
-- 5. Wallets: a new starting balance moves the linked goals too;
--    a wallet with linked goals keeps its currency
-- ------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.sync_goals_from_wallet()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER  -- fires inside account deletion (auth role): see 007b
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.opening_balance IS DISTINCT FROM OLD.opening_balance THEN
    UPDATE public.goals g SET current_amount = g.current_amount WHERE g.wallet_id = NEW.id;
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_wallets_goal_sync ON public.wallets;
CREATE TRIGGER trg_wallets_goal_sync
  AFTER UPDATE OF opening_balance ON public.wallets
  FOR EACH ROW EXECUTE FUNCTION public.sync_goals_from_wallet();

CREATE OR REPLACE FUNCTION public.keep_goal_wallet_currency()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.currency IS DISTINCT FROM OLD.currency
     AND EXISTS (SELECT 1 FROM public.goals g WHERE g.wallet_id = OLD.id) THEN
    RAISE EXCEPTION 'The currency of a wallet in use cannot change' USING ERRCODE = 'BB400';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_wallets_goal_currency ON public.wallets;
CREATE TRIGGER trg_wallets_goal_currency
  BEFORE UPDATE OF currency ON public.wallets
  FOR EACH ROW EXECUTE FUNCTION public.keep_goal_wallet_currency();

COMMIT;

-- ------------------------------------------------------------------
-- CHECK after running (expected results in comments)
-- ------------------------------------------------------------------
-- SELECT column_name FROM information_schema.columns
--   WHERE table_schema = 'public' AND table_name = 'goals' AND column_name = 'wallet_id';   -- 1 row
-- SELECT tgname FROM pg_trigger WHERE tgname IN
--   ('apply_goal_wallet_trigger', 'trg_transactions_goal_sync', 'trg_wallets_goal_sync', 'trg_wallets_goal_currency'); -- 4 rows
-- SELECT count(*) FROM public.goals WHERE wallet_id IS NOT NULL;                             -- 0 (nothing linked yet)
