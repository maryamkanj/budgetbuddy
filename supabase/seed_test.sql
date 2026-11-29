-- seed_test.sql : 300 deterministic transactions for ONE test account.
--
-- !! There is no dev database: this runs against production. Use a throwaway
-- !! account only, never a real user. Back up first if in doubt.
--
-- 1. Replace test-user@example.com below (2 places) with the test account's email.
-- 2. Run PART 1 in the Supabase SQL editor.
-- 3. Run PART 2 and compare with what the app shows.
-- 4. Run PART 3 to remove the seed rows when done.
-- Every seeded row has note = 'seed_test', so cleanup never touches real rows.

-- ============================================================
-- PART 1: insert (re-running first deletes the previous seed rows)
-- ============================================================
DELETE FROM public.transactions
WHERE note = 'seed_test'
  AND user_id = (SELECT id FROM public.users WHERE email = 'test-user@example.com');

INSERT INTO public.transactions (user_id, category, user_category, amount, currency, type, note, date)
SELECT
  u.id,
  (ARRAY['Food','Transport','Bills','Entertainment','Other'])[1 + g % 5]::public.transaction_category,
  CASE WHEN g % 5 = 4 AND g % 2 = 0 THEN 'Gym' END,          -- some 'Other' rows get a custom label
  CASE WHEN g % 7 = 0
       THEN (150000 + (g * 1000) % 900000)::numeric        -- LBP rows (every 7th)
       ELSE round(((g * 37) % 25000) / 100.0 + 1, 2)        -- USD 1.00 .. 251.00
  END,
  CASE WHEN g % 7 = 0 THEN 'LBP' ELSE 'USD' END::public.currency_type,
  CASE WHEN g % 4 = 0 THEN 'Saving' ELSE 'Spending' END::public.transaction_type,
  'seed_test',
  CURRENT_DATE - (g % 120)                                   -- spread over the last 120 days
FROM generate_series(1, 300) AS g
CROSS JOIN (SELECT id FROM public.users WHERE email = 'test-user@example.com') AS u;

-- ============================================================
-- PART 2: expected numbers (compare with the UI)
-- ============================================================
-- Replace the email once more here.
-- Same method as the app: sum per (type, currency), convert each group once.
WITH me AS (SELECT id, currency::text AS display FROM public.users WHERE email = 'test-user@example.com'),
rate AS (
  SELECT COALESCE((SELECT NULLIF(value, '')::numeric FROM public.system_config
                   WHERE key = 'exchange_rate_lbp_usd'), 89699.58) AS r
),
periods(period, since, until) AS (
  VALUES ('this month', date_trunc('month', CURRENT_DATE)::date,
                        (date_trunc('month', CURRENT_DATE) + interval '1 month - 1 day')::date),
         ('this year',  date_trunc('year',  CURRENT_DATE)::date,
                        (date_trunc('year',  CURRENT_DATE) + interval '1 year - 1 day')::date)
),
groups AS (
  SELECT p.period, t.type::text AS type, t.currency::text AS cur, sum(t.amount) AS native, count(*) AS n
  FROM periods p
  JOIN public.transactions t ON t.date BETWEEN p.since AND p.until
  JOIN me ON t.user_id = me.id
  GROUP BY 1, 2, 3
)
SELECT g.period, g.type, sum(g.n) AS n,
  sum(CASE
        WHEN g.cur = me.display THEN g.native
        WHEN me.display = 'USD' THEN round(g.native / rate.r, 2)
        ELSE round(g.native * rate.r, 0)
      END) AS total_in_profile_currency,
  sum(CASE WHEN g.cur = 'USD' THEN g.native ELSE round(g.native / rate.r, 2) END) AS total_in_usd
FROM groups g, me, rate
GROUP BY 1, 2
UNION ALL
SELECT 'all time', NULL, count(*), NULL, NULL
FROM public.transactions t JOIN me ON t.user_id = me.id
ORDER BY 1, 2;
-- Dashboard "Total Spending / Total Saving"      = 'this month' rows (profile currency)
-- Transactions page "Monthly Spending / Savings" = 'this month' rows (profile currency)
-- Transactions page "Total Activity"             = 'all time' n
-- Reports (current year) "Total Income" = Saving / "Total Expenses" = Spending (total_in_usd)

-- ============================================================
-- PART 3: cleanup
-- ============================================================
-- DELETE FROM public.transactions
-- WHERE note = 'seed_test'
--   AND user_id = (SELECT id FROM public.users WHERE email = 'test-user@example.com');
