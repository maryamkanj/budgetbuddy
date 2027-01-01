-- ============================================================
-- 012_saving_flow.sql  (transfers are not saving, step 39)
-- ============================================================
-- 'Saved' counts only money that enters or leaves a savings/investment
-- wallet. Until now every Saving row (a transfer between two wallets) was
-- counted as saved, so moving money Bank -> Cash, or taking it OUT of
-- savings, raised the saved total and the savings rate.
--
-- get_transaction_aggregates gains one column, saving_sign, for Saving rows:
--    1 = into a savings/investment wallet from another kind
--   -1 = out of a savings/investment wallet to another kind
--    0 = everyday <-> everyday (salary, cash), or savings <-> investment
--   NULL for Spending and Income rows.
-- The amount stays the row's amount in the row's currency (what left the
-- source wallet). The sign follows the wallets' kinds at read time.
--
-- The return type changes, so the function is dropped and created again
-- (CREATE OR REPLACE cannot change a return type). Code deployed before this
-- step ignores the new column and still sums every Saving row, exactly as
-- today, so this can run before the new code ships.
--
-- ROLLBACK: run the 1a block of 011_legacy_cleanup.sql after
--   DROP FUNCTION public.get_transaction_aggregates(date, date, text);
--
-- Idempotent: safe to run more than once.

-- ------------------------------------------------------------
-- PREVIEW (run on its own first; read-only): how existing transfers count
--
-- SELECT
--   CASE (CASE WHEN tw.kind IN ('savings', 'investment') THEN 1 ELSE 0 END)
--      - (CASE WHEN w.kind  IN ('savings', 'investment') THEN 1 ELSE 0 END)
--     WHEN 1 THEN 'into savings' WHEN -1 THEN 'out of savings' ELSE 'not saving'
--   END AS counted_as,
--   t.currency,
--   count(*) AS rows,
--   sum(t.amount) AS total
-- FROM public.transactions t
-- JOIN public.wallets w ON w.id = t.wallet_id
-- LEFT JOIN public.wallets tw ON tw.id = t.to_wallet_id
-- WHERE t.type = 'Saving'
-- GROUP BY 1, 2
-- ORDER BY 1, 2;
-- ------------------------------------------------------------

BEGIN;

DROP FUNCTION IF EXISTS public.get_transaction_aggregates(date, date, text);

CREATE FUNCTION public.get_transaction_aggregates(
  p_from date,
  p_to date,
  p_bucket text DEFAULT 'month'
)
RETURNS TABLE (
  bucket_start date,
  type public.transaction_type,
  category_label text,
  currency public.currency_type,
  saving_sign smallint,
  total numeric,
  tx_count bigint
)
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
  IF p_to - p_from > 400 THEN
    RAISE EXCEPTION 'Date range too large' USING ERRCODE = '22023';
  END IF;
  IF p_bucket NOT IN ('week', 'month') THEN
    RAISE EXCEPTION 'Invalid bucket' USING ERRCODE = '22023';
  END IF;

  RETURN QUERY
  SELECT
    date_trunc(p_bucket, t.date)::date AS bucket_start,
    t.type,
    c.name AS category_label,
    t.currency,
    CASE WHEN t.type = 'Saving' THEN
      ((CASE WHEN tw.kind IN ('savings', 'investment') THEN 1 ELSE 0 END)
     - (CASE WHEN w.kind  IN ('savings', 'investment') THEN 1 ELSE 0 END))::smallint
    END AS saving_sign,
    SUM(t.amount)::numeric AS total,
    COUNT(*)::bigint AS tx_count
  FROM public.transactions t
  JOIN public.categories c ON c.id = t.category_id
  JOIN public.wallets w ON w.id = t.wallet_id
  LEFT JOIN public.wallets tw ON tw.id = t.to_wallet_id
  WHERE t.user_id = auth.uid()
    AND t.date >= p_from
    AND t.date <= p_to
  GROUP BY 1, 2, 3, 4, 5
  ORDER BY 1, 2, 3, 4, 5;
END;
$$;

REVOKE ALL ON FUNCTION public.get_transaction_aggregates(date, date, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_transaction_aggregates(date, date, text) FROM anon;
GRANT EXECUTE ON FUNCTION public.get_transaction_aggregates(date, date, text) TO authenticated;

COMMIT;

-- ------------------------------------------------------------
-- VERIFY (run after; read-only)
--
-- 1. The result includes saving_sign smallint:
-- SELECT pg_get_function_result('public.get_transaction_aggregates(date,date,text)'::regprocedure);
--
-- 2. anon_can_run = false, authenticated_can_run = true:
-- SELECT
--   has_function_privilege('anon', 'public.get_transaction_aggregates(date,date,text)', 'EXECUTE') AS anon_can_run,
--   has_function_privilege('authenticated', 'public.get_transaction_aggregates(date,date,text)', 'EXECUTE') AS authenticated_can_run;
--
-- 3. Still invoker (RLS applies), same search_path: prosecdef = false
-- SELECT prosecdef, proconfig FROM pg_proc
-- WHERE oid = 'public.get_transaction_aggregates(date,date,text)'::regprocedure;
-- ------------------------------------------------------------
