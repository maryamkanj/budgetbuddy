-- 006a_income_type.sql  (idempotent: safe to run more than once)
--
-- Run this FIRST, on its own, then run 006_wallets.sql.
-- Postgres cannot use a new enum value in the same transaction that adds it,
-- so this file must be committed before 006 refers to 'Income'.

ALTER TYPE public.transaction_type ADD VALUE IF NOT EXISTS 'Income';

-- VERIFY: should list Spending, Saving, Income
-- SELECT enum_range(NULL::public.transaction_type);
