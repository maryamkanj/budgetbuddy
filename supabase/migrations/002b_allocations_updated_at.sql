-- 002b_allocations_updated_at.sql  (idempotent: safe to run more than once)
--
-- Bug: salary_allocations has the update_updated_at trigger, which sets
-- NEW.updated_at, but the table had no updated_at column. Every UPDATE on
-- salary_allocations failed with error 42703 (undefined column).
-- Fix: add the missing column. No existing data is changed.

ALTER TABLE public.salary_allocations
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW();

-- Make sure the trigger exists (older databases may not have it)
DROP TRIGGER IF EXISTS update_salary_allocations_updated_at ON public.salary_allocations;
CREATE TRIGGER update_salary_allocations_updated_at
  BEFORE UPDATE ON public.salary_allocations
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
