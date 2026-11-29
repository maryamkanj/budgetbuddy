-- 003_aggregates.sql  (idempotent: safe to run more than once)
--
-- Problem: the dashboard computed totals and charts from the 10 most recent
-- transactions, and reports pulled every row of a year to the browser
-- (silently capped at 1000 rows by PostgREST).
-- Fix: one aggregate RPC that sums on the server. It is SECURITY INVOKER, so
-- RLS on transactions still applies, and it also filters on auth.uid().
--
-- Totals are returned per currency (no conversion here): the app converts
-- USD/LBP with the configured rate in src/lib/utils/money.ts.

-- ------------------------------------------------------------
-- Indexes
-- ------------------------------------------------------------
-- Range scans filtered by type (spending/saving totals per period).
CREATE INDEX IF NOT EXISTS idx_transactions_user_type_date
  ON public.transactions (user_id, type, date);

-- Stable keyset pagination: ORDER BY date DESC, id DESC.
CREATE INDEX IF NOT EXISTS idx_transactions_user_date_id
  ON public.transactions (user_id, date DESC, id DESC);

-- ------------------------------------------------------------
-- get_transaction_aggregates
-- ------------------------------------------------------------
-- p_from, p_to : inclusive date range (max 400 days)
-- p_bucket     : 'week' (ISO weeks, Monday start) or 'month'
-- Returns one row per (bucket, type, category label, currency).
-- category_label = user_category when category is 'Other' and one is set,
-- otherwise the enum value (same rule the UI already uses).
CREATE OR REPLACE FUNCTION public.get_transaction_aggregates(
  p_from date,
  p_to date,
  p_bucket text DEFAULT 'month'
)
RETURNS TABLE (
  bucket_start date,
  type public.transaction_type,
  category_label text,
  currency public.currency_type,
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
    CASE
      WHEN t.category = 'Other' AND NULLIF(btrim(t.user_category), '') IS NOT NULL
        THEN btrim(t.user_category)
      ELSE t.category::text
    END AS category_label,
    t.currency,
    SUM(t.amount)::numeric AS total,
    COUNT(*)::bigint AS tx_count
  FROM public.transactions t
  WHERE t.user_id = auth.uid()
    AND t.date >= p_from
    AND t.date <= p_to
  GROUP BY 1, 2, 3, 4
  ORDER BY 1, 2, 3, 4;
END;
$$;

REVOKE ALL ON FUNCTION public.get_transaction_aggregates(date, date, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_transaction_aggregates(date, date, text) FROM anon;
GRANT EXECUTE ON FUNCTION public.get_transaction_aggregates(date, date, text) TO authenticated;
