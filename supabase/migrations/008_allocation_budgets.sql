-- ============================================================
-- 008_allocation_budgets.sql  (allocations become budgets, step 34)
-- ============================================================
-- Each salary allocation becomes a monthly budget for one EXPENSE category:
-- "Food: $450 of $600 spent" counts this pay period's spending in that
-- category, from the salary's wallet (computed by the app on read).
--
-- Until now allocations stored a category NAME from a separate list
-- (kind 'allocation': Housing, Transportation, Healthcare, ...), which no
-- spending could be matched against. This migration:
--   1. adds two common spending categories for everyone: Housing, Utilities;
--   2. adds salary_allocations.category_id -> categories (expense only);
--   3. links every existing allocation to an expense category:
--        same name (the user's own first, then the system one), with two
--        synonyms: Transportation -> Transport, Healthcare -> Health;
--        'Savings' and 'Investments' are saving, not spending: left unlinked
--        (they stay plan lines without a spent amount);
--        any other name gets a personal expense category with that name
--        (e.g. Clothing, Debt Payment, custom ones), so nothing is lost;
--   4. a trigger keeps category (text) and category_id in step: new clients
--      send category_id and the name is filled in; old clients send only the
--      name and the id is looked up (never created).
-- Existing allocation names are left exactly as they are.
--
-- The 'allocation' categories are kept (unused from now on); dropping them
-- is a later cleanup.
--
-- Rules (SQLSTATE 'BB400', shown to the user as is):
--   * an allocation's category must be an expense category, system or the
--     salary owner's own;
--   * a category used by a budget cannot be deleted (FK NO ACTION, like
--     transactions); deleting an account still works (same statement).
-- No DELETE triggers here (see 007b: those fire inside account deletion).
--
-- BEFORE RUNNING: run the PREVIEW query below to see how each existing
-- allocation will be linked.
--
-- Idempotent: safe to run more than once. Runs in one transaction.
--
-- ROLLBACK (manual; allocations keep their names):
--   DROP TRIGGER IF EXISTS sync_allocation_category_trigger ON public.salary_allocations;
--   DROP FUNCTION IF EXISTS public.sync_allocation_category();
--   DROP FUNCTION IF EXISTS public.expense_category_for_label(uuid, text);
--   ALTER TABLE public.salary_allocations DROP COLUMN IF EXISTS category_id;
--   -- Housing and Utilities stay (transactions may use them by then)

-- ------------------------------------------------------------
-- PREVIEW (run on its own first; read-only). "creates" = a personal
-- expense category will be made; "unlinked" = stays a plan line.
--
-- SELECT a.category AS allocation, count(*) AS allocations,
--   CASE
--     WHEN lower(btrim(a.category)) IN ('savings', 'investments') THEN 'unlinked'
--     WHEN EXISTS (SELECT 1 FROM public.categories c
--                  WHERE c.kind = 'expense' AND (c.user_id IS NULL OR c.user_id = s.user_id)
--                    AND lower(c.name) = CASE lower(btrim(a.category))
--                      WHEN 'transportation' THEN 'transport' WHEN 'healthcare' THEN 'health'
--                      ELSE lower(btrim(a.category)) END)
--       OR lower(btrim(a.category)) IN ('housing', 'utilities') THEN 'links to an existing category'
--     ELSE 'creates'
--   END AS result
-- FROM public.salary_allocations a JOIN public.salaries s ON s.id = a.salary_id
-- GROUP BY 1, 3 ORDER BY 3, 1;
-- ------------------------------------------------------------

BEGIN;

-- ------------------------------------------------------------------
-- 1. Two common spending categories for everyone
-- ------------------------------------------------------------------

INSERT INTO public.categories (user_id, name, kind)
SELECT NULL, n, 'expense' FROM unnest(ARRAY['Housing', 'Utilities']) AS n
ON CONFLICT DO NOTHING;

-- ------------------------------------------------------------------
-- 2. salary_allocations.category_id
-- ------------------------------------------------------------------

ALTER TABLE public.salary_allocations ADD COLUMN IF NOT EXISTS category_id uuid;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'salary_allocations_category_id_fkey') THEN
    ALTER TABLE public.salary_allocations
      ADD CONSTRAINT salary_allocations_category_id_fkey FOREIGN KEY (category_id)
      REFERENCES public.categories (id) ON DELETE NO ACTION;
  END IF;
END;
$$;

CREATE INDEX IF NOT EXISTS idx_salary_allocations_category
  ON public.salary_allocations (category_id) WHERE category_id IS NOT NULL;

-- ------------------------------------------------------------------
-- 3. The expense category an allocation name stands for (NULL if none)
-- ------------------------------------------------------------------
-- The user's own category first (their existing spending uses it), then the
-- system one. SECURITY INVOKER: RLS limits it to system + own categories.

CREATE OR REPLACE FUNCTION public.expense_category_for_label(p_user uuid, p_label text)
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
  SELECT c.id
  FROM public.categories c
  WHERE c.kind = 'expense'
    AND (c.user_id IS NULL OR c.user_id = p_user)
    AND lower(c.name) = CASE lower(btrim(p_label))
      WHEN 'transportation' THEN 'transport'
      WHEN 'healthcare' THEN 'health'
      ELSE lower(btrim(p_label))
    END
  ORDER BY c.user_id NULLS LAST
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.expense_category_for_label(uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.expense_category_for_label(uuid, text) FROM anon;
GRANT EXECUTE ON FUNCTION public.expense_category_for_label(uuid, text) TO authenticated, service_role;

-- ------------------------------------------------------------------
-- 4. Backfill (before the trigger exists, so names stay untouched)
-- ------------------------------------------------------------------

-- 4a. Personal expense categories for names with no match
INSERT INTO public.categories (user_id, name, kind)
SELECT DISTINCT ON (s.user_id, lower(btrim(left(btrim(a.category), 50))))
       s.user_id, btrim(left(btrim(a.category), 50)), 'expense'
FROM public.salary_allocations a
JOIN public.salaries s ON s.id = a.salary_id
WHERE a.category_id IS NULL
  AND char_length(btrim(a.category)) > 0
  AND lower(btrim(a.category)) NOT IN ('savings', 'investments')
  AND public.expense_category_for_label(s.user_id, a.category) IS NULL
ON CONFLICT DO NOTHING;

-- 4b. Link every allocation that has a spending category
UPDATE public.salary_allocations a
SET category_id = public.expense_category_for_label(s.user_id, a.category)
FROM public.salaries s
WHERE s.id = a.salary_id
  AND a.category_id IS NULL
  AND lower(btrim(a.category)) NOT IN ('savings', 'investments');

-- ------------------------------------------------------------------
-- 5. Keep category (name) and category_id in step
-- ------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.sync_allocation_category()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_owner uuid;
  c_user uuid;
  c_name text;
  c_kind text;
BEGIN
  -- Fast path: amount recomputes (005) and percentage edits
  IF TG_OP = 'UPDATE'
     AND NEW.category_id IS NOT DISTINCT FROM OLD.category_id
     AND NEW.category IS NOT DISTINCT FROM OLD.category THEN
    RETURN NEW;
  END IF;

  SELECT user_id INTO v_owner FROM public.salaries WHERE id = NEW.salary_id;

  -- Old clients send only the name: look the id up (NULL = plan line only)
  IF NEW.category_id IS NULL
     OR (TG_OP = 'UPDATE' AND NEW.category_id IS NOT DISTINCT FROM OLD.category_id) THEN
    NEW.category_id := public.expense_category_for_label(v_owner, NEW.category);
    RETURN NEW;
  END IF;

  SELECT user_id, name, kind INTO c_user, c_name, c_kind
  FROM public.categories WHERE id = NEW.category_id;
  IF NOT FOUND OR (c_user IS NOT NULL AND c_user IS DISTINCT FROM v_owner) THEN
    RAISE EXCEPTION 'Category not found' USING ERRCODE = 'BB400';
  END IF;
  IF c_kind <> 'expense' THEN
    RAISE EXCEPTION 'A budget needs a spending category' USING ERRCODE = 'BB400';
  END IF;

  NEW.category := c_name;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS sync_allocation_category_trigger ON public.salary_allocations;
CREATE TRIGGER sync_allocation_category_trigger
  BEFORE INSERT OR UPDATE ON public.salary_allocations
  FOR EACH ROW EXECUTE FUNCTION public.sync_allocation_category();

COMMIT;

-- ------------------------------------------------------------------
-- CHECK after running (expected results in comments)
-- ------------------------------------------------------------------
-- SELECT count(*) FROM public.categories WHERE user_id IS NULL AND kind = 'expense';      -- 11
-- SELECT count(*) FROM public.salary_allocations
--   WHERE category_id IS NULL AND lower(btrim(category)) NOT IN ('savings', 'investments'); -- 0
-- SELECT c.kind, count(*) FROM public.salary_allocations a
--   JOIN public.categories c ON c.id = a.category_id GROUP BY 1;                           -- only 'expense'
-- SELECT tgname FROM pg_trigger WHERE tgname = 'sync_allocation_category_trigger';        -- 1 row
