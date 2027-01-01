-- ============================================================
-- 011_legacy_cleanup.sql  (drop what was kept for old clients, step 38)
-- ============================================================
-- Removes the compatibility parts left by earlier migrations. Nothing in
-- src/ reads them any more (grep proof in the step 38 report):
--
--   1. transactions.category (enum) and transactions.user_category: the old
--      label columns, kept in step with category_id by the 004/006 trigger.
--      category_id (NOT NULL since 004) is the only category now.
--      - get_transaction_aggregates: labels come from categories.name only;
--      - sync_transaction_category keeps its checks (category exists, is the
--        user's own or a system one, kind matches the type) and no longer
--        writes or reads the old columns;
--      - the enum type transaction_category and the index on the old column
--        go with it.
--   2. custom_categories: the pre-004 table, copied into categories by 004.
--   3. salaries.name: an unused duplicate of salary_name.
--   4. categories of kind 'allocation': unused since 008 (allocations are
--      budgets on spending categories). The kind is no longer allowed.
--      salary_allocations.category (the name) STAYS: it is kept in step with
--      category_id by the 008 trigger and it is the label of plan-only lines
--      (Savings, Investments), which have no category_id.
--
-- Safety: a read-only PREVIEW first; inside, checks that stop the whole
-- migration (one transaction) if anything still depends on what is dropped.
-- The category delete uses FK NO ACTION: a row still in use makes it fail.
-- No DELETE triggers (see 007b).
--
-- ROLLBACK: dropped columns and the table cannot be restored by SQL. Take a
-- backup first (Database > Backups, or the dump command in the step 38
-- report). Re-running 004 is NOT a rollback.
--
-- Idempotent: safe to run more than once.

-- ------------------------------------------------------------
-- PREVIEW (run on its own first; read-only)
--
-- SELECT
--   (SELECT count(*) FROM public.transactions WHERE category_id IS NULL)          AS tx_without_category_id,  -- must be 0
--   (SELECT count(*) FROM public.categories WHERE kind = 'allocation')            AS allocation_categories,   -- deleted
--   (SELECT count(*) FROM public.salary_allocations a JOIN public.categories c
--      ON c.id = a.category_id WHERE c.kind = 'allocation')                       AS allocations_on_them,     -- must be 0
--   (SELECT count(*) FROM public.recurring_transactions r JOIN public.categories c
--      ON c.id = r.category_id WHERE c.kind = 'allocation')                       AS rules_on_them,           -- must be 0
--   (SELECT count(*) FROM public.custom_categories)                               AS custom_categories_rows,  -- copied by 004
--   (SELECT count(*) FROM public.custom_categories cc WHERE NOT EXISTS (
--      SELECT 1 FROM public.categories c WHERE c.user_id = cc.user_id
--        AND lower(c.name) = lower(btrim(cc.name))))                             AS custom_not_copied;       -- must be 0
-- ------------------------------------------------------------

BEGIN;

-- ------------------------------------------------------------------
-- 0. Stop if anything still depends on what is dropped
-- ------------------------------------------------------------------

DO $$
DECLARE
  v_missing boolean := false;
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns
             WHERE table_schema = 'public' AND table_name = 'transactions' AND column_name = 'category_id' AND is_nullable = 'YES') THEN
    RAISE EXCEPTION 'transactions.category_id must be NOT NULL (run 004 first)';
  END IF;
  IF to_regclass('public.custom_categories') IS NOT NULL THEN
    -- EXECUTE (the table may already be gone) does not set FOUND: read the answer INTO
    EXECUTE $q$
      SELECT EXISTS (
        SELECT 1 FROM public.custom_categories cc
        WHERE NOT EXISTS (SELECT 1 FROM public.categories c
                          WHERE c.user_id = cc.user_id AND lower(c.name) = lower(btrim(cc.name)))) $q$
      INTO v_missing;
    IF v_missing THEN
      RAISE EXCEPTION 'Some custom_categories rows are not in categories: run 004 first';
    END IF;
  END IF;
END;
$$;

-- ------------------------------------------------------------------
-- 1. transactions: category_id only
-- ------------------------------------------------------------------

-- 1a. Aggregates: label = the category's name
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
    c.name AS category_label,
    t.currency,
    SUM(t.amount)::numeric AS total,
    COUNT(*)::bigint AS tx_count
  FROM public.transactions t
  JOIN public.categories c ON c.id = t.category_id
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

-- 1b. Category checks, without the old columns (same trigger, same messages)
CREATE OR REPLACE FUNCTION public.sync_transaction_category()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  c_user uuid;
  c_kind text;
  v_kind text := CASE NEW.type WHEN 'Spending' THEN 'expense' WHEN 'Income' THEN 'income' ELSE 'saving' END;
BEGIN
  -- Fast path: updates that touch neither the category nor the type
  IF TG_OP = 'UPDATE'
     AND NEW.category_id IS NOT DISTINCT FROM OLD.category_id
     AND NEW.type IS NOT DISTINCT FROM OLD.type THEN
    RETURN NEW;
  END IF;

  SELECT user_id, kind INTO c_user, c_kind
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
  RETURN NEW;
END;
$$;

-- 1c. The old columns and their enum (the index on category goes with it)
ALTER TABLE public.transactions DROP COLUMN IF EXISTS user_category;
ALTER TABLE public.transactions DROP COLUMN IF EXISTS category;
DROP TYPE IF EXISTS public.transaction_category;

-- ------------------------------------------------------------------
-- 2. custom_categories (its policies and trigger go with it)
-- ------------------------------------------------------------------

DROP TABLE IF EXISTS public.custom_categories;

-- ------------------------------------------------------------------
-- 3. salaries.name
-- ------------------------------------------------------------------

ALTER TABLE public.salaries DROP COLUMN IF EXISTS name;

-- ------------------------------------------------------------------
-- 4. 'allocation' categories (FK NO ACTION: fails if any is still used)
-- ------------------------------------------------------------------

DELETE FROM public.categories WHERE kind = 'allocation';

ALTER TABLE public.categories DROP CONSTRAINT IF EXISTS categories_kind_check;
ALTER TABLE public.categories ADD CONSTRAINT categories_kind_check
  CHECK (kind IN ('expense', 'saving', 'income'));

COMMIT;

-- ------------------------------------------------------------------
-- CHECK after running (expected results in comments)
-- ------------------------------------------------------------------
-- SELECT column_name FROM information_schema.columns
--   WHERE table_schema = 'public' AND table_name = 'transactions'
--     AND column_name IN ('category', 'user_category');                 -- 0 rows
-- SELECT to_regclass('public.custom_categories');                       -- NULL
-- SELECT column_name FROM information_schema.columns
--   WHERE table_schema = 'public' AND table_name = 'salaries' AND column_name = 'name';  -- 0 rows
-- SELECT count(*) FROM public.categories WHERE kind = 'allocation';     -- 0
-- SELECT to_regtype('public.transaction_category');                     -- NULL
