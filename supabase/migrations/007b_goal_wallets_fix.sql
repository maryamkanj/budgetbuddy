-- ============================================================
-- 007b_goal_wallets_fix.sql  (run after 007_goal_wallets.sql)
-- ============================================================
-- Fixes account deletion ("Database error deleting user") after 007.
--
-- Deleting an account starts in auth.users and cascades to public.users,
-- transactions, wallets and goals, run by Supabase's internal auth role.
-- 007 added an AFTER DELETE trigger on transactions (and one on wallets)
-- that reads and touches public.goals and public.wallets; that role has no
-- rights on them, so the whole delete failed.
--
-- The two "refresh linked goals" trigger functions now run with the
-- owner's rights (SECURITY DEFINER), like Supabase recommends for triggers
-- that fire from auth. This is safe:
--   * they only fire for a row the caller was already allowed to write
--     (RLS on transactions and wallets), and only re-save the goals linked
--     to that row's own wallets (ownership was checked when they were linked);
--   * the re-save recomputes from the stored data (apply_goal_wallet), it
--     takes no value from the caller;
--   * trigger functions cannot be called directly.
-- search_path is pinned (set in 007) so nothing can be shadowed.
--
-- Idempotent: safe to run more than once.

BEGIN;

ALTER FUNCTION public.sync_goals_from_transactions() SECURITY DEFINER;
ALTER FUNCTION public.sync_goals_from_wallet() SECURITY DEFINER;

COMMIT;

-- CHECK (expected: both rows show prosecdef = true)
-- SELECT proname, prosecdef FROM pg_proc
--   WHERE proname IN ('sync_goals_from_transactions', 'sync_goals_from_wallet');
