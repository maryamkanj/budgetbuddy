-- ============================================================
-- 009_user_exchange_rate.sql  (your own exchange rate, step 36)
-- ============================================================
-- Each user may set their own LBP-per-USD rate. The app converts with it
-- everywhere (totals, charts, reports, the suggested "amount received" of a
-- transfer) and falls back to the global rate in system_config when it is
-- not set (NULL). Transfers keep the rate stored on them: nothing here
-- touches transactions.
--
--   users.exchange_rate             LBP per 1 USD, NULL = use the global rate
--   users.exchange_rate_updated_at  when it was last changed (set by the
--                                   database, not by the client)
--
-- Rules:
--   * the rate is between 1,000 and 1,000,000 LBP per USD, 2 decimals
--     (CHECK; the app validates the same range first);
--   * exchange_rate_updated_at follows exchange_rate: a client cannot set it.
-- Users can already update their own row (002 users_update_own); the
-- protected-columns trigger (001) does not cover these two columns, on
-- purpose. The new trigger fires on UPDATE only and reads no other table,
-- so account deletion is unaffected.
--
-- Idempotent: safe to run more than once. Runs in one transaction.
--
-- ROLLBACK (manual):
--   DROP TRIGGER IF EXISTS stamp_exchange_rate_trigger ON public.users;
--   DROP FUNCTION IF EXISTS public.stamp_exchange_rate();
--   ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_exchange_rate_range;
--   ALTER TABLE public.users DROP COLUMN IF EXISTS exchange_rate_updated_at;
--   ALTER TABLE public.users DROP COLUMN IF EXISTS exchange_rate;

BEGIN;

ALTER TABLE public.users ADD COLUMN IF NOT EXISTS exchange_rate numeric(12,2);
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS exchange_rate_updated_at timestamptz;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'users_exchange_rate_range') THEN
    ALTER TABLE public.users
      ADD CONSTRAINT users_exchange_rate_range
      CHECK (exchange_rate IS NULL OR exchange_rate BETWEEN 1000 AND 1000000);
  END IF;
END;
$$;

-- exchange_rate_updated_at: now() when the rate changes, otherwise unchanged
CREATE OR REPLACE FUNCTION public.stamp_exchange_rate()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.exchange_rate IS DISTINCT FROM OLD.exchange_rate THEN
    NEW.exchange_rate_updated_at := now();
  ELSE
    NEW.exchange_rate_updated_at := OLD.exchange_rate_updated_at;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS stamp_exchange_rate_trigger ON public.users;
CREATE TRIGGER stamp_exchange_rate_trigger
  BEFORE UPDATE ON public.users
  FOR EACH ROW EXECUTE FUNCTION public.stamp_exchange_rate();

COMMIT;

-- ------------------------------------------------------------------
-- CHECK after running (expected results in comments)
-- ------------------------------------------------------------------
-- SELECT column_name, data_type FROM information_schema.columns
--   WHERE table_schema = 'public' AND table_name = 'users'
--     AND column_name LIKE 'exchange_rate%' ORDER BY 1;          -- 2 rows: numeric, timestamp with time zone
-- SELECT count(*) FROM public.users WHERE exchange_rate IS NOT NULL;  -- 0 (nobody has one yet)
-- SELECT tgname FROM pg_trigger WHERE tgname = 'stamp_exchange_rate_trigger';  -- 1 row
