-- ============================================================
-- 004_categories.sql  (step 12: unify categories)
-- ============================================================
-- One `categories` table replaces the three overlapping models
-- (transaction_category enum, transactions.user_category text,
-- custom_categories). System defaults have user_id NULL.
--
-- ADDITIVE ONLY: transactions.category (enum), transactions.user_category
-- and public.custom_categories are kept. A trigger keeps the legacy
-- columns in sync from category_id, so old code paths and rollback work.
-- Dropping them is a later cleanup migration.
--
-- BEFORE RUNNING: back up (Dashboard > Database > Backups, or export
-- `transactions` and `custom_categories` as CSV from the Table editor).
-- Run the PREVIEW query below first to see which labels will be merged.
--
-- Idempotent: safe to run more than once. Runs in a single transaction;
-- if anything fails (e.g. a transaction cannot be mapped) nothing changes.
--
-- Side effect: the backfill UPDATE fires the updated_at trigger, so every
-- existing transaction gets updated_at = now() once.
--
-- ROLLBACK (manual):
--   DROP TRIGGER IF EXISTS trg_transactions_category ON public.transactions;
--   DROP FUNCTION IF EXISTS public.sync_transaction_category();
--   ALTER TABLE public.transactions DROP COLUMN IF EXISTS category_id;
--   -- re-run the CREATE OR REPLACE FUNCTION block from 003_aggregates.sql
--   DROP TABLE IF EXISTS public.categories;
-- ============================================================

-- ------------------------------------------------------------
-- PREVIEW (run on its own, before the migration; read-only):
-- labels that differ only by case/whitespace will be merged into one category.
--
-- SELECT user_id, type, lower(btrim(user_category)) AS merged_as,
--        array_agg(DISTINCT user_category) AS variants, count(*) AS tx
-- FROM public.transactions
-- WHERE category = 'Other' AND NULLIF(btrim(user_category), '') IS NOT NULL
-- GROUP BY 1, 2, 3
-- HAVING count(DISTINCT user_category) > 1;
-- ------------------------------------------------------------

BEGIN;

-- 1) Table ----------------------------------------------------
CREATE TABLE IF NOT EXISTS public.categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES public.users(id) ON DELETE CASCADE,  -- NULL = system default
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 50 AND name = btrim(name)),
  kind text NOT NULL CHECK (kind IN ('expense', 'saving', 'allocation')),
  icon text CHECK (icon IS NULL OR char_length(icon) <= 50),
  color text CHECK (color IS NULL OR color ~ '^#[0-9A-Fa-f]{6}$'),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- One name per (owner, kind), case-insensitive. System rows share the zero uuid.
CREATE UNIQUE INDEX IF NOT EXISTS categories_owner_name_kind_key
  ON public.categories (COALESCE(user_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(name), kind);
CREATE INDEX IF NOT EXISTS idx_categories_user_kind ON public.categories (user_id, kind);

-- 2) RLS ------------------------------------------------------
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "categories_select_own_or_system" ON public.categories;
CREATE POLICY "categories_select_own_or_system" ON public.categories
  FOR SELECT TO authenticated USING (user_id IS NULL OR user_id = auth.uid());

DROP POLICY IF EXISTS "categories_insert_own" ON public.categories;
CREATE POLICY "categories_insert_own" ON public.categories
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "categories_delete_own" ON public.categories;
CREATE POLICY "categories_delete_own" ON public.categories
  FOR DELETE TO authenticated USING (user_id = auth.uid());

-- No UPDATE path (no rename yet; renaming would desync the legacy label columns)
REVOKE ALL ON TABLE public.categories FROM anon;
REVOKE UPDATE, TRUNCATE, REFERENCES, TRIGGER ON TABLE public.categories FROM authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.categories TO authenticated;

-- 3) System defaults (same lists as categoryConstants.ts) ----
INSERT INTO public.categories (user_id, name, kind)
SELECT NULL, n, 'expense' FROM unnest(ARRAY[
  'Food','Transport','Bills','Entertainment','Shopping','Health','Education','Travel','Other'
]) AS n
ON CONFLICT DO NOTHING;

INSERT INTO public.categories (user_id, name, kind)
SELECT NULL, n, 'saving' FROM unnest(ARRAY[
  'Emergency Fund','Retirement','Vacation','Down Payment','Investment','Health','Education','Other'
]) AS n
ON CONFLICT DO NOTHING;

INSERT INTO public.categories (user_id, name, kind)
SELECT NULL, n, 'allocation' FROM unnest(ARRAY[
  'Housing','Food','Transportation','Utilities','Healthcare','Entertainment','Savings',
  'Investments','Debt Payment','Education','Personal Care','Clothing','Gifts','Donations','Other'
]) AS n
ON CONFLICT DO NOTHING;

-- 4) Copy custom_categories (same ids), skipping names that equal a system default
INSERT INTO public.categories (id, user_id, name, kind, created_at)
SELECT cc.id, cc.user_id, btrim(cc.name), cc.type, COALESCE(cc.created_at, now())
FROM public.custom_categories cc
WHERE char_length(btrim(cc.name)) BETWEEN 1 AND 50
  AND NOT EXISTS (
    SELECT 1 FROM public.categories s
    WHERE s.user_id IS NULL AND lower(s.name) = lower(btrim(cc.name)) AND s.kind = cc.type
  )
ON CONFLICT DO NOTHING;

-- 5) transactions.category_id ----------------------------------
ALTER TABLE public.transactions ADD COLUMN IF NOT EXISTS category_id uuid;

-- 5a) Create user categories for free-text labels with no match
INSERT INTO public.categories (user_id, name, kind)
SELECT DISTINCT ON (x.user_id, lower(x.label), x.kind) x.user_id, x.label, x.kind
FROM (
  SELECT t.user_id,
         btrim(left(btrim(t.user_category), 50)) AS label,
         CASE t.type WHEN 'Spending' THEN 'expense' ELSE 'saving' END AS kind
  FROM public.transactions t
  WHERE t.category_id IS NULL
    AND t.category = 'Other'
    AND NULLIF(btrim(t.user_category), '') IS NOT NULL
  UNION ALL
  -- enum values that are not a default of that kind (e.g. a Saving tx with category 'Food')
  SELECT t.user_id, t.category::text,
         CASE t.type WHEN 'Spending' THEN 'expense' ELSE 'saving' END
  FROM public.transactions t
  WHERE t.category_id IS NULL
    AND NOT (t.category = 'Other' AND NULLIF(btrim(t.user_category), '') IS NOT NULL)
) x
WHERE NOT EXISTS (
  SELECT 1 FROM public.categories c
  WHERE (c.user_id IS NULL OR c.user_id = x.user_id)
    AND lower(c.name) = lower(btrim(x.label)) AND c.kind = x.kind
)
ORDER BY x.user_id, lower(x.label), x.kind, x.label
ON CONFLICT DO NOTHING;

-- 5b) Point every transaction at its category (system match wins over user match)
UPDATE public.transactions t
SET category_id = (
  SELECT c.id
  FROM public.categories c
  WHERE (c.user_id IS NULL OR c.user_id = t.user_id)
    AND c.kind = CASE t.type WHEN 'Spending' THEN 'expense' ELSE 'saving' END
    AND lower(c.name) = lower(
      CASE WHEN t.category = 'Other' AND NULLIF(btrim(t.user_category), '') IS NOT NULL
           THEN btrim(left(btrim(t.user_category), 50))
           ELSE t.category::text
      END)
  ORDER BY c.user_id NULLS FIRST
  LIMIT 1
)
WHERE t.category_id IS NULL;

-- 5c) Fails (and rolls everything back) if any row could not be mapped
ALTER TABLE public.transactions ALTER COLUMN category_id SET NOT NULL;

-- NO ACTION (not RESTRICT): the check runs at end of statement, so deleting a
-- user (which cascades to both categories and transactions) still works,
-- while deleting a category that is in use is rejected with 23503.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'transactions_category_id_fkey'
  ) THEN
    ALTER TABLE public.transactions
      ADD CONSTRAINT transactions_category_id_fkey
      FOREIGN KEY (category_id) REFERENCES public.categories(id) ON DELETE NO ACTION;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_transactions_category_id ON public.transactions (category_id);

-- 6) Integrity trigger + legacy column sync --------------------
-- The FK alone would accept another user's category id (FK checks bypass RLS).
-- This trigger also fills the legacy enum/user_category so old readers and
-- rollback keep working: enum value when the name matches one, else Other+name.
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
  -- (the IF reads up to the first THEN, which would be the CASE's own THEN).
  v_kind text := CASE NEW.type WHEN 'Spending' THEN 'expense' ELSE 'saving' END;
BEGIN
  -- Backward compatibility for clients that still send only the legacy columns
  -- (the currently deployed app until the new code ships): derive category_id
  -- on insert, or when an update changed the legacy label but not category_id.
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
    NEW.category_id := v_id;  -- stays NULL if unknown -> 'Invalid category' below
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

DROP TRIGGER IF EXISTS trg_transactions_category ON public.transactions;
CREATE TRIGGER trg_transactions_category
  BEFORE INSERT OR UPDATE ON public.transactions
  FOR EACH ROW EXECUTE FUNCTION public.sync_transaction_category();

-- 7) Aggregates: label comes from categories (legacy fallback kept) -----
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
    COALESCE(
      c.name,
      CASE
        WHEN t.category = 'Other' AND NULLIF(btrim(t.user_category), '') IS NOT NULL
          THEN btrim(t.user_category)
        ELSE t.category::text
      END
    ) AS category_label,
    t.currency,
    SUM(t.amount)::numeric AS total,
    COUNT(*)::bigint AS tx_count
  FROM public.transactions t
  LEFT JOIN public.categories c ON c.id = t.category_id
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

COMMIT;

-- ------------------------------------------------------------
-- VERIFY (run after; each should match expectations):
-- SELECT count(*) FROM public.transactions WHERE category_id IS NULL;            -- 0
-- SELECT kind, count(*) FROM public.categories WHERE user_id IS NULL GROUP BY 1; -- expense 9, saving 8, allocation 15
-- SELECT count(*) FROM public.transactions t JOIN public.categories c ON c.id = t.category_id
--  WHERE lower(c.name) <> lower(CASE WHEN t.category = 'Other' AND t.user_category IS NOT NULL
--        THEN btrim(t.user_category) ELSE t.category::text END);                 -- 0 (labels unchanged)
-- ------------------------------------------------------------
