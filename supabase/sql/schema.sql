--
-- PostgreSQL database dump
--

\restrict Sin6gICeQ32EzKen79CAEyyt8dw5ToS3Tu8sKXG8by2z47y2nb5o4hQT3yKdlia

-- Dumped from database version 17.12
-- Dumped by pg_dump version 17.12 (Debian 17.12-1.pgdg13+1)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: public; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA public;


--
-- Name: SCHEMA public; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON SCHEMA public IS 'standard public schema';


--
-- Name: currency_type; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.currency_type AS ENUM (
    'USD',
    'LBP'
);


--
-- Name: goal_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.goal_status AS ENUM (
    'Active',
    'Completed',
    'Failed'
);


--
-- Name: subscription_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.subscription_status AS ENUM (
    'active',
    'cancelled',
    'past_due'
);


--
-- Name: subscription_tier; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.subscription_tier AS ENUM (
    'Free',
    'Pro',
    'Business'
);


--
-- Name: transaction_type; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.transaction_type AS ENUM (
    'Spending',
    'Saving',
    'Income'
);


--
-- Name: usage_metric; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.usage_metric AS ENUM (
    'transactions',
    'goals',
    'salaries',
    'team_members'
);


--
-- Name: apply_goal_wallet(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.apply_goal_wallet() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_changed boolean;
  w_user uuid;
  w_currency public.currency_type;
  w_archived timestamptz;
BEGIN
  IF NEW.wallet_id IS NULL THEN
    RETURN NEW;  -- manual progress, as before
  END IF;

  v_changed := TG_OP = 'INSERT' OR NEW.wallet_id IS DISTINCT FROM OLD.wallet_id;

  SELECT user_id, currency, archived_at INTO w_user, w_currency, w_archived
  FROM public.wallets WHERE id = NEW.wallet_id;

  IF NOT FOUND THEN
    -- The wallet is going away in the same statement (e.g. an account being
    -- deleted): keep the row as it is instead of failing the delete.
    IF NOT v_changed THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'Wallet not found' USING ERRCODE = 'BB400';
  END IF;
  IF w_user <> NEW.user_id THEN
    RAISE EXCEPTION 'Wallet not found' USING ERRCODE = 'BB400';
  END IF;
  IF w_currency::text <> NEW.target_currency::text THEN
    RAISE EXCEPTION 'The goal and its wallet must use the same currency' USING ERRCODE = 'BB400';
  END IF;
  IF v_changed AND w_archived IS NOT NULL THEN
    RAISE EXCEPTION 'This wallet is archived' USING ERRCODE = 'BB400';
  END IF;

  NEW.current_amount := LEAST(GREATEST(COALESCE(public.wallet_balance(NEW.wallet_id), 0), 0), 9999999999.99);
  RETURN NEW;
END;
$$;


--
-- Name: apply_transaction_wallet_rules(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.apply_transaction_wallet_rules() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_legacy boolean;
  v_wallet_changed boolean;
  v_to_changed boolean;
  w_user uuid;
  w_currency public.currency_type;
  w_archived timestamptz;
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_wallet_changed := true;
    v_to_changed := true;
    -- A client that knows nothing about wallets (the app before step 28)
    v_legacy := NEW.wallet_id IS NULL AND NEW.to_wallet_id IS NULL;
  ELSE
    v_wallet_changed := NEW.wallet_id IS DISTINCT FROM OLD.wallet_id;
    v_to_changed := NEW.to_wallet_id IS DISTINCT FROM OLD.to_wallet_id;

    -- Fast path: nothing wallet-related changed (e.g. a note edit, or salary_id
    -- set to NULL by a salary deletion). Only a new salary link needs a check.
    IF NOT v_wallet_changed AND NOT v_to_changed
       AND NEW.currency IS NOT DISTINCT FROM OLD.currency
       AND NEW.type IS NOT DISTINCT FROM OLD.type
       AND NEW.amount IS NOT DISTINCT FROM OLD.amount
       AND NEW.to_amount IS NOT DISTINCT FROM OLD.to_amount
       AND NEW.exchange_rate IS NOT DISTINCT FROM OLD.exchange_rate
       AND (NEW.salary_id IS NULL OR NEW.salary_id IS NOT DISTINCT FROM OLD.salary_id) THEN
      RETURN NEW;
    END IF;

    -- An old client changed currency or type without touching the wallets
    v_legacy := NOT v_wallet_changed AND NOT v_to_changed
                AND (NEW.currency IS DISTINCT FROM OLD.currency OR NEW.type IS DISTINCT FROM OLD.type);
  END IF;

  IF v_legacy THEN
    IF NEW.type <> 'Saving' THEN
      NEW.to_wallet_id := NULL;
    END IF;
    IF NEW.wallet_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM public.wallets WHERE id = NEW.wallet_id AND currency = NEW.currency
    ) THEN
      NEW.wallet_id := public.default_wallet_id(NEW.user_id, NEW.currency, false);
      v_wallet_changed := true;
    END IF;
    IF NEW.type = 'Saving' AND (NEW.to_wallet_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM public.wallets WHERE id = NEW.to_wallet_id AND currency = NEW.currency
    )) THEN
      NEW.to_wallet_id := public.default_wallet_id(NEW.user_id, NEW.currency, true);
      v_to_changed := true;
    END IF;
    NEW.to_amount := NULL;  -- same currency: set to amount below
  END IF;

  -- Source wallet
  IF NEW.wallet_id IS NULL THEN
    RAISE EXCEPTION 'Choose a wallet' USING ERRCODE = 'BB400';
  END IF;
  SELECT user_id, currency, archived_at INTO w_user, w_currency, w_archived
  FROM public.wallets WHERE id = NEW.wallet_id;
  IF NOT FOUND OR w_user <> NEW.user_id THEN
    RAISE EXCEPTION 'Wallet not found' USING ERRCODE = 'BB400';
  END IF;
  IF v_wallet_changed AND w_archived IS NOT NULL THEN
    RAISE EXCEPTION 'This wallet is archived' USING ERRCODE = 'BB400';
  END IF;
  IF w_currency <> NEW.currency THEN
    RAISE EXCEPTION 'The currency must match the wallet''s currency' USING ERRCODE = 'BB400';
  END IF;

  IF NEW.type = 'Saving' THEN
    IF NEW.to_wallet_id IS NULL THEN
      RAISE EXCEPTION 'Choose the wallet the money goes to' USING ERRCODE = 'BB400';
    END IF;
    IF NEW.to_wallet_id = NEW.wallet_id THEN
      RAISE EXCEPTION 'Choose two different wallets' USING ERRCODE = 'BB400';
    END IF;
    SELECT user_id, currency, archived_at INTO w_user, w_currency, w_archived
    FROM public.wallets WHERE id = NEW.to_wallet_id;
    IF NOT FOUND OR w_user <> NEW.user_id THEN
      RAISE EXCEPTION 'Wallet not found' USING ERRCODE = 'BB400';
    END IF;
    IF v_to_changed AND w_archived IS NOT NULL THEN
      RAISE EXCEPTION 'This wallet is archived' USING ERRCODE = 'BB400';
    END IF;
    IF w_currency = NEW.currency THEN
      NEW.to_amount := NEW.amount;
      NEW.exchange_rate := NULL;
    ELSE
      IF NEW.to_amount IS NULL THEN
        RAISE EXCEPTION 'Enter the amount received' USING ERRCODE = 'BB400';
      END IF;
      -- Stored as LBP per 1 USD, whichever way the money moved
      NEW.exchange_rate := round(
        CASE WHEN NEW.currency = 'USD' THEN NEW.to_amount / NEW.amount ELSE NEW.amount / NEW.to_amount END, 6);
    END IF;
  ELSE
    IF NEW.to_wallet_id IS NOT NULL THEN
      RAISE EXCEPTION 'Only a saving moves money to another wallet' USING ERRCODE = 'BB400';
    END IF;
    NEW.to_amount := NULL;
    NEW.exchange_rate := NULL;
  END IF;

  -- Salary payments
  IF NEW.salary_id IS NOT NULL THEN
    IF NEW.type <> 'Income' THEN
      RAISE EXCEPTION 'Only income can be linked to a salary' USING ERRCODE = 'BB400';
    END IF;
    IF TG_OP = 'INSERT' OR NEW.salary_id IS DISTINCT FROM OLD.salary_id THEN
      IF NOT EXISTS (SELECT 1 FROM public.salaries WHERE id = NEW.salary_id AND user_id = NEW.user_id) THEN
        RAISE EXCEPTION 'Salary not found' USING ERRCODE = 'BB400';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;


--
-- Name: check_recurring_refs(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.check_recurring_refs() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF NEW.wallet_id IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM public.wallets WHERE id = NEW.wallet_id AND user_id = NEW.user_id) THEN
    RAISE EXCEPTION 'Wallet not found' USING ERRCODE = 'BB400';
  END IF;
  IF NEW.to_wallet_id IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM public.wallets WHERE id = NEW.to_wallet_id AND user_id = NEW.user_id) THEN
    RAISE EXCEPTION 'Wallet not found' USING ERRCODE = 'BB400';
  END IF;
  IF NEW.category_id IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM public.categories WHERE id = NEW.category_id AND (user_id IS NULL OR user_id = NEW.user_id)) THEN
    RAISE EXCEPTION 'Category not found' USING ERRCODE = 'BB400';
  END IF;
  IF NEW.salary_id IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM public.salaries WHERE id = NEW.salary_id AND user_id = NEW.user_id) THEN
    RAISE EXCEPTION 'Salary not found' USING ERRCODE = 'BB400';
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: check_transaction_recurring(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.check_transaction_recurring() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF NOT EXISTS (
       SELECT 1 FROM public.recurring_transactions
       WHERE id = NEW.recurring_id AND user_id = NEW.user_id) THEN
    RAISE EXCEPTION 'Repeating rule not found' USING ERRCODE = 'BB400';
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: default_wallet_id(uuid, public.currency_type, boolean); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.default_wallet_id(p_user uuid, p_currency public.currency_type, p_savings boolean) RETURNS uuid
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_id uuid;
  v_base text;
  v_name text;
  v_n integer := 1;
BEGIN
  -- Two parallel first transactions must not both create "Main (USD)".
  PERFORM pg_advisory_xact_lock(hashtextextended(p_user::text || ':default_wallet', 0));

  SELECT w.id INTO v_id
  FROM public.wallets w
  WHERE w.user_id = p_user
    AND w.currency = p_currency
    AND w.archived_at IS NULL
    AND w.kind = ANY (CASE WHEN p_savings THEN ARRAY['savings', 'investment'] ELSE ARRAY['salary', 'cash'] END)
  ORDER BY (w.kind = CASE WHEN p_savings THEN 'savings' ELSE 'salary' END) DESC, w.created_at, w.id
  LIMIT 1;

  IF v_id IS NOT NULL THEN
    RETURN v_id;
  END IF;

  v_base := CASE WHEN p_savings THEN 'Savings' ELSE 'Main' END || ' (' || p_currency::text || ')';
  v_name := v_base;
  WHILE EXISTS (
    SELECT 1 FROM public.wallets
    WHERE user_id = p_user AND archived_at IS NULL AND lower(name) = lower(v_name)
  ) LOOP
    v_n := v_n + 1;
    v_name := v_base || ' ' || v_n;
  END LOOP;

  INSERT INTO public.wallets (user_id, name, kind, currency, system_created)
  VALUES (p_user, v_name, CASE WHEN p_savings THEN 'savings' ELSE 'cash' END, p_currency, true)
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;


--
-- Name: derive_goal_status(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.derive_goal_status() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  IF NEW.status IS DISTINCT FROM 'Failed' THEN
    NEW.status := CASE
      WHEN NEW.target_amount > 0 AND coalesce(NEW.current_amount, 0) >= NEW.target_amount THEN 'Completed'
      ELSE 'Active'
    END;
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: enforce_allocation_rules(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.enforce_allocation_rules() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
DECLARE
  v_base numeric;
  v_currency public.currency_type;
  v_other numeric;
BEGIN
  -- Lock the salary row: concurrent allocation writes on one salary run one at a time.
  SELECT base_salary, currency INTO v_base, v_currency
    FROM public.salaries WHERE id = NEW.salary_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Salary not found' USING ERRCODE = '23503';
  END IF;

  SELECT coalesce(sum(percentage), 0) INTO v_other
    FROM public.salary_allocations
   WHERE salary_id = NEW.salary_id
     AND id IS DISTINCT FROM NEW.id;

  IF v_other + NEW.percentage > 100 THEN
    RAISE EXCEPTION 'Allocations cannot exceed 100%% of the salary' USING ERRCODE = '23514';
  END IF;

  NEW.allocated_amount := round(v_base * NEW.percentage / 100, CASE WHEN v_currency = 'LBP' THEN 0 ELSE 2 END);
  RETURN NEW;
END;
$$;


--
-- Name: enforce_custom_category_plan(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.enforce_custom_category_plan() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  IF public.is_trusted_context() OR NEW.user_id IS NULL THEN
    RETURN NEW;
  END IF;
  IF public.user_tier(NEW.user_id) = 'Free' THEN
    RAISE EXCEPTION 'Custom categories need a paid plan' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: enforce_plan_limit(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.enforce_plan_limit() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
DECLARE
  v_resource text := TG_TABLE_NAME;      -- transactions | goals | salaries
  v_limit integer;
  v_count integer;
BEGIN
  IF v_resource = 'transactions' AND NOT public.is_trusted_context() THEN
    NEW.created_at := now();
  END IF;

  IF public.is_trusted_context() THEN
    RETURN NEW;
  END IF;

  v_limit := public.plan_limit(public.user_tier(NEW.user_id), v_resource);
  IF v_limit IS NULL THEN
    RETURN NEW;
  END IF;

  -- Serialise inserts per user and table, so parallel requests cannot overshoot.
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.user_id::text || ':' || v_resource, 0));

  IF v_resource = 'transactions' THEN
    SELECT count(*) INTO v_count FROM public.transactions
     WHERE user_id = NEW.user_id
       AND created_at >= date_trunc('month', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';
  ELSIF v_resource = 'goals' THEN
    SELECT count(*) INTO v_count FROM public.goals WHERE user_id = NEW.user_id;
  ELSE
    SELECT count(*) INTO v_count FROM public.salaries WHERE user_id = NEW.user_id;
  END IF;

  IF v_count >= v_limit THEN
    RAISE EXCEPTION 'Plan limit reached for %', v_resource USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: enforce_salary_wallet(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.enforce_salary_wallet() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  w_user uuid;
  w_currency public.currency_type;
  w_archived timestamptz;
BEGIN
  IF NEW.wallet_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT user_id, currency, archived_at INTO w_user, w_currency, w_archived
  FROM public.wallets WHERE id = NEW.wallet_id;

  IF TG_OP = 'UPDATE' AND NEW.wallet_id IS NOT DISTINCT FROM OLD.wallet_id THEN
    IF NEW.currency IS DISTINCT FROM OLD.currency AND w_currency IS DISTINCT FROM NEW.currency THEN
      NEW.wallet_id := NULL;
    END IF;
    RETURN NEW;
  END IF;

  IF NOT FOUND OR w_user <> NEW.user_id THEN
    RAISE EXCEPTION 'Wallet not found' USING ERRCODE = 'BB400';
  END IF;
  IF w_archived IS NOT NULL THEN
    RAISE EXCEPTION 'This wallet is archived' USING ERRCODE = 'BB400';
  END IF;
  IF w_currency <> NEW.currency THEN
    RAISE EXCEPTION 'The salary and its wallet must use the same currency' USING ERRCODE = 'BB400';
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: enforce_wallet_rules(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.enforce_wallet_rules() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_trusted boolean := public.is_trusted_context();
  v_check_limit boolean := false;
  v_limit integer;
  v_count integer;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NOT v_trusted THEN
      -- Only default wallets made by the transactions trigger (a nested
      -- trigger, depth 2) may be system rows; a direct insert is depth 1.
      IF pg_trigger_depth() < 2 THEN
        NEW.system_created := false;
      END IF;
      NEW.archived_at := NULL;
      NEW.created_at := now();
    END IF;
    v_check_limit := NOT NEW.system_created;
  ELSE
    IF NOT v_trusted THEN
      NEW.system_created := OLD.system_created;
      NEW.created_at := OLD.created_at;
    END IF;
    IF NEW.currency IS DISTINCT FROM OLD.currency AND (
         EXISTS (SELECT 1 FROM public.transactions t WHERE t.wallet_id = OLD.id OR t.to_wallet_id = OLD.id)
      OR EXISTS (SELECT 1 FROM public.salaries s WHERE s.wallet_id = OLD.id)) THEN
      RAISE EXCEPTION 'The currency of a wallet in use cannot change' USING ERRCODE = 'BB400';
    END IF;
    -- Un-archiving brings a wallet back into use: it then counts like any other.
    IF OLD.archived_at IS NOT NULL AND NEW.archived_at IS NULL THEN
      IF NOT v_trusted THEN
        NEW.system_created := false;
      END IF;
      v_check_limit := NOT NEW.system_created;
    END IF;
  END IF;

  IF v_check_limit AND NOT v_trusted THEN
    v_limit := public.plan_limit(public.user_tier(NEW.user_id), 'wallets');
    IF v_limit IS NOT NULL THEN
      PERFORM pg_advisory_xact_lock(hashtextextended(NEW.user_id::text || ':wallets', 0));
      SELECT count(*) INTO v_count FROM public.wallets
       WHERE user_id = NEW.user_id
         AND archived_at IS NULL
         AND NOT system_created
         AND id <> NEW.id;
      IF v_count >= v_limit THEN
        RAISE EXCEPTION 'You have reached your plan''s wallet limit. Archive a wallet or upgrade your plan.'
          USING ERRCODE = 'BB400';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: expense_category_for_label(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.expense_category_for_label(p_user uuid, p_label text) RETURNS uuid
    LANGUAGE sql STABLE
    SET search_path TO 'public', 'pg_temp'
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


--
-- Name: get_transaction_aggregates(date, date, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.get_transaction_aggregates(p_from date, p_to date, p_bucket text DEFAULT 'month'::text) RETURNS TABLE(bucket_start date, type public.transaction_type, category_label text, currency public.currency_type, total numeric, tx_count bigint)
    LANGUAGE plpgsql STABLE
    SET search_path TO 'public', 'pg_temp'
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


--
-- Name: get_wallet_balances(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.get_wallet_balances() RETURNS TABLE(wallet_id uuid, balance numeric)
    LANGUAGE sql STABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
  WITH flows AS (
    SELECT t.wallet_id AS wid,
           CASE WHEN t.type = 'Income' THEN t.amount ELSE -t.amount END AS delta
    FROM public.transactions t
    WHERE t.user_id = auth.uid()
    UNION ALL
    SELECT t.to_wallet_id, t.to_amount
    FROM public.transactions t
    WHERE t.user_id = auth.uid() AND t.to_wallet_id IS NOT NULL
  )
  SELECT w.id, w.opening_balance + COALESCE(SUM(f.delta), 0)
  FROM public.wallets w
  LEFT JOIN flows f ON f.wid = w.id
  WHERE w.user_id = auth.uid()
  GROUP BY w.id, w.opening_balance, w.created_at
  ORDER BY w.created_at, w.id;
$$;


--
-- Name: get_wallet_flow(uuid, date, date); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.get_wallet_flow(p_wallet uuid, p_from date, p_to date) RETURNS TABLE(income numeric, spending numeric, transfers_in numeric, transfers_out numeric)
    LANGUAGE plpgsql STABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;
  IF p_from IS NULL OR p_to IS NULL OR p_from > p_to THEN
    RAISE EXCEPTION 'Invalid date range' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.wallets w WHERE w.id = p_wallet AND w.user_id = auth.uid()) THEN
    RAISE EXCEPTION 'Wallet not found' USING ERRCODE = 'BB400';
  END IF;

  RETURN QUERY
  SELECT
    COALESCE(SUM(t.amount) FILTER (WHERE t.wallet_id = p_wallet AND t.type = 'Income'), 0)::numeric,
    COALESCE(SUM(t.amount) FILTER (WHERE t.wallet_id = p_wallet AND t.type = 'Spending'), 0)::numeric,
    COALESCE(SUM(t.to_amount) FILTER (WHERE t.to_wallet_id = p_wallet), 0)::numeric,
    COALESCE(SUM(t.amount) FILTER (WHERE t.wallet_id = p_wallet AND t.type = 'Saving'), 0)::numeric
  FROM public.transactions t
  WHERE t.user_id = auth.uid()
    AND (t.wallet_id = p_wallet OR t.to_wallet_id = p_wallet)
    AND t.date >= p_from
    AND t.date <= p_to;
END;
$$;


--
-- Name: handle_new_user(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.handle_new_user() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  INSERT INTO public.users (id, email, name)
  VALUES (NEW.id, NEW.email, NEW.raw_user_meta_data->>'name');
  RETURN NEW;
END;
$$;


--
-- Name: is_trusted_context(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.is_trusted_context() RETURNS boolean
    LANGUAGE sql STABLE
    SET search_path TO 'public'
    AS $$
  -- Only the request's role decides: anon and signed-in users are 'anon' and
  -- 'authenticated'; the service key is 'service_role'; the SQL editor has no
  -- request, so NULL. (current_user is not used: inside a SECURITY DEFINER
  -- function it is the owner, which would trust everyone.)
  SELECT coalesce(auth.role(), 'service_role') = 'service_role';
$$;


--
-- Name: keep_goal_wallet_currency(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.keep_goal_wallet_currency() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF NEW.currency IS DISTINCT FROM OLD.currency
     AND EXISTS (SELECT 1 FROM public.goals g WHERE g.wallet_id = OLD.id) THEN
    RAISE EXCEPTION 'The currency of a wallet in use cannot change' USING ERRCODE = 'BB400';
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: keep_transaction_created_at(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.keep_transaction_created_at() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  IF NOT public.is_trusted_context() THEN
    NEW.created_at := OLD.created_at;
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: plan_limit(public.subscription_tier, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.plan_limit(p_tier public.subscription_tier, p_resource text) RETURNS integer
    LANGUAGE sql IMMUTABLE
    AS $$
  SELECT CASE p_tier
    WHEN 'Free' THEN CASE p_resource
      WHEN 'transactions' THEN 200 WHEN 'goals' THEN 10 WHEN 'salaries' THEN 2 WHEN 'wallets' THEN 3 END
    WHEN 'Pro' THEN CASE p_resource WHEN 'salaries' THEN 5 END
    ELSE NULL
  END;
$$;


--
-- Name: protect_user_columns(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.protect_user_columns() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  IF coalesce(auth.role(), 'service_role') = 'service_role'
     OR current_user IN ('postgres', 'supabase_admin') THEN
    RETURN NEW;
  END IF;

  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.email IS DISTINCT FROM OLD.email
     OR NEW.subscription_tier IS DISTINCT FROM OLD.subscription_tier
     OR NEW.stripe_customer_id IS DISTINCT FROM OLD.stripe_customer_id
     OR NEW.email_verified IS DISTINCT FROM OLD.email_verified
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Modifying protected columns is not allowed'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;


--
-- Name: recompute_allocations_on_salary_change(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.recompute_allocations_on_salary_change() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  IF NEW.base_salary IS DISTINCT FROM OLD.base_salary OR NEW.currency IS DISTINCT FROM OLD.currency THEN
    UPDATE public.salary_allocations
       SET allocated_amount = round(NEW.base_salary * percentage / 100, CASE WHEN NEW.currency = 'LBP' THEN 0 ELSE 2 END)
     WHERE salary_id = NEW.id;
  END IF;
  RETURN NULL;
END;
$$;


--
-- Name: rls_auto_enable(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.rls_auto_enable() RETURNS event_trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog'
    AS $$
DECLARE
  cmd record;
BEGIN
  FOR cmd IN
    SELECT *
    FROM pg_event_trigger_ddl_commands()
    WHERE command_tag IN ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
      AND object_type IN ('table','partitioned table')
  LOOP
     IF cmd.schema_name IS NOT NULL AND cmd.schema_name IN ('public') AND cmd.schema_name NOT IN ('pg_catalog','information_schema') AND cmd.schema_name NOT LIKE 'pg_toast%' AND cmd.schema_name NOT LIKE 'pg_temp%' THEN
      BEGIN
        EXECUTE format('alter table if exists %s enable row level security', cmd.object_identity);
        RAISE LOG 'rls_auto_enable: enabled RLS on %', cmd.object_identity;
      EXCEPTION
        WHEN OTHERS THEN
          RAISE LOG 'rls_auto_enable: failed to enable RLS on %', cmd.object_identity;
      END;
     ELSE
        RAISE LOG 'rls_auto_enable: skip % (either system schema or not in enforced list: %.)', cmd.object_identity, cmd.schema_name;
     END IF;
  END LOOP;
END;
$$;


--
-- Name: stamp_exchange_rate(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.stamp_exchange_rate() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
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


--
-- Name: sync_allocation_category(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.sync_allocation_category() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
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


--
-- Name: sync_goals_from_transactions(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.sync_goals_from_transactions() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_ids uuid[] := '{}';
BEGIN
  IF TG_OP = 'UPDATE'
     AND NEW.wallet_id IS NOT DISTINCT FROM OLD.wallet_id
     AND NEW.to_wallet_id IS NOT DISTINCT FROM OLD.to_wallet_id
     AND NEW.type IS NOT DISTINCT FROM OLD.type
     AND NEW.amount IS NOT DISTINCT FROM OLD.amount
     AND NEW.to_amount IS NOT DISTINCT FROM OLD.to_amount THEN
    RETURN NULL;  -- e.g. a note edit: no balance changed
  END IF;

  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    v_ids := v_ids || ARRAY[NEW.wallet_id, NEW.to_wallet_id];
  END IF;
  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    v_ids := v_ids || ARRAY[OLD.wallet_id, OLD.to_wallet_id];
  END IF;

  UPDATE public.goals g
  SET current_amount = g.current_amount
  WHERE g.wallet_id = ANY (v_ids)
    AND EXISTS (SELECT 1 FROM public.wallets w WHERE w.id = g.wallet_id);
  RETURN NULL;
END;
$$;


--
-- Name: sync_goals_from_wallet(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.sync_goals_from_wallet() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF NEW.opening_balance IS DISTINCT FROM OLD.opening_balance THEN
    UPDATE public.goals g SET current_amount = g.current_amount WHERE g.wallet_id = NEW.id;
  END IF;
  RETURN NULL;
END;
$$;


--
-- Name: sync_transaction_category(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.sync_transaction_category() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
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


--
-- Name: update_updated_at_column(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.update_updated_at_column() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;


--
-- Name: user_tier(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.user_tier(p_user uuid) RETURNS public.subscription_tier
    LANGUAGE sql STABLE
    SET search_path TO 'public'
    AS $$
  -- Runs with the caller's rights: row-level security lets a user read only
  -- their own row, so this cannot reveal anyone else's plan.
  SELECT coalesce((SELECT subscription_tier FROM public.users WHERE id = p_user), 'Free'::public.subscription_tier);
$$;


--
-- Name: wallet_balance(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.wallet_balance(p_wallet uuid) RETURNS numeric
    LANGUAGE sql STABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT w.opening_balance
    + COALESCE((SELECT SUM(CASE WHEN t.type = 'Income' THEN t.amount ELSE -t.amount END)
                FROM public.transactions t WHERE t.wallet_id = w.id), 0)
    + COALESCE((SELECT SUM(t.to_amount)
                FROM public.transactions t WHERE t.to_wallet_id = w.id), 0)
  FROM public.wallets w
  WHERE w.id = p_wallet;
$$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: categories; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.categories (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid,
    name text NOT NULL,
    kind text NOT NULL,
    icon text,
    color text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT categories_color_check CHECK (((color IS NULL) OR (color ~ '^#[0-9A-Fa-f]{6}$'::text))),
    CONSTRAINT categories_icon_check CHECK (((icon IS NULL) OR (char_length(icon) <= 50))),
    CONSTRAINT categories_kind_check CHECK ((kind = ANY (ARRAY['expense'::text, 'saving'::text, 'income'::text]))),
    CONSTRAINT categories_name_check CHECK ((((char_length(name) >= 1) AND (char_length(name) <= 50)) AND (name = btrim(name))))
);


--
-- Name: error_logs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.error_logs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    error_message text NOT NULL,
    stack_trace text,
    context jsonb,
    user_id uuid,
    created_at timestamp with time zone DEFAULT now()
);


--
-- Name: goals; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.goals (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    title text NOT NULL,
    target_amount numeric(12,2) NOT NULL,
    target_currency public.currency_type DEFAULT 'USD'::public.currency_type NOT NULL,
    current_amount numeric(12,2) DEFAULT 0,
    deadline date NOT NULL,
    status public.goal_status DEFAULT 'Active'::public.goal_status,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    wallet_id uuid,
    CONSTRAINT goals_current_amount_check CHECK ((current_amount >= (0)::numeric)),
    CONSTRAINT goals_target_amount_check CHECK ((target_amount > (0)::numeric))
);


--
-- Name: recurring_transactions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.recurring_transactions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    type public.transaction_type NOT NULL,
    wallet_id uuid,
    to_wallet_id uuid,
    category_id uuid,
    amount numeric(12,2),
    currency public.currency_type,
    day_of_month smallint,
    note text,
    salary_id uuid,
    start_date date NOT NULL,
    end_date date,
    last_created_on date,
    paused boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT recurring_end_after_start CHECK (((end_date IS NULL) OR (end_date >= start_date))),
    CONSTRAINT recurring_kind CHECK ((((salary_id IS NOT NULL) AND (type = 'Income'::public.transaction_type)) OR ((salary_id IS NULL) AND (wallet_id IS NOT NULL) AND (category_id IS NOT NULL) AND (amount IS NOT NULL) AND (currency IS NOT NULL) AND (day_of_month IS NOT NULL) AND ((type = 'Saving'::public.transaction_type) = (to_wallet_id IS NOT NULL))))),
    CONSTRAINT recurring_transactions_amount_check CHECK ((amount > (0)::numeric)),
    CONSTRAINT recurring_transactions_day_of_month_check CHECK (((day_of_month >= 1) AND (day_of_month <= 31))),
    CONSTRAINT recurring_transactions_note_check CHECK ((char_length(note) <= 500))
);


--
-- Name: salaries; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.salaries (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    salary_name text,
    company_name text,
    base_salary numeric(12,2) NOT NULL,
    currency public.currency_type DEFAULT 'USD'::public.currency_type NOT NULL,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone,
    wallet_id uuid,
    pay_day smallint,
    CONSTRAINT salaries_base_salary_check CHECK ((base_salary > (0)::numeric)),
    CONSTRAINT salaries_pay_day_range CHECK (((pay_day IS NULL) OR ((pay_day >= 1) AND (pay_day <= 31))))
);


--
-- Name: salary_allocations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.salary_allocations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    salary_id uuid NOT NULL,
    category text NOT NULL,
    percentage numeric(5,2) NOT NULL,
    allocated_amount numeric(12,2) NOT NULL,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    category_id uuid,
    CONSTRAINT salary_allocations_allocated_amount_check CHECK ((allocated_amount >= (0)::numeric)),
    CONSTRAINT salary_allocations_percentage_check CHECK (((percentage > (0)::numeric) AND (percentage <= (100)::numeric)))
);


--
-- Name: subscriptions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.subscriptions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    tier public.subscription_tier NOT NULL,
    status public.subscription_status DEFAULT 'active'::public.subscription_status,
    stripe_subscription_id text,
    stripe_price_id text,
    current_period_start timestamp with time zone,
    current_period_end timestamp with time zone,
    cancel_at_period_end boolean DEFAULT false,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now()
);


--
-- Name: system_config; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.system_config (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    key text NOT NULL,
    value text NOT NULL,
    description text,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now()
);


--
-- Name: transactions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.transactions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    amount numeric(12,2) NOT NULL,
    currency public.currency_type DEFAULT 'USD'::public.currency_type NOT NULL,
    type public.transaction_type NOT NULL,
    note text,
    date date NOT NULL,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    category_id uuid NOT NULL,
    wallet_id uuid NOT NULL,
    to_wallet_id uuid,
    to_amount numeric(16,2),
    exchange_rate numeric(18,6),
    salary_id uuid,
    recurring_id uuid,
    CONSTRAINT transactions_amount_check CHECK ((amount > (0)::numeric)),
    CONSTRAINT transactions_exchange_rate_positive CHECK (((exchange_rate IS NULL) OR (exchange_rate > (0)::numeric))),
    CONSTRAINT transactions_salary_is_income CHECK (((salary_id IS NULL) OR (type = 'Income'::public.transaction_type))),
    CONSTRAINT transactions_to_amount_positive CHECK (((to_amount IS NULL) OR (to_amount > (0)::numeric))),
    CONSTRAINT transactions_transfer_shape CHECK ((((type = 'Saving'::public.transaction_type) AND (to_wallet_id IS NOT NULL) AND (to_amount IS NOT NULL) AND (to_wallet_id <> wallet_id)) OR ((type <> 'Saving'::public.transaction_type) AND (to_wallet_id IS NULL) AND (to_amount IS NULL) AND (exchange_rate IS NULL))))
);


--
-- Name: usage_tracking; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.usage_tracking (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    metric public.usage_metric NOT NULL,
    count integer DEFAULT 0 NOT NULL,
    period_start date NOT NULL,
    period_end date NOT NULL,
    created_at timestamp with time zone DEFAULT now()
);


--
-- Name: user_activity_logs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_activity_logs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    action text NOT NULL,
    metadata jsonb,
    ip_address text,
    user_agent text,
    created_at timestamp with time zone DEFAULT now()
);


--
-- Name: users; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.users (
    id uuid NOT NULL,
    email text NOT NULL,
    name text NOT NULL,
    subscription_tier public.subscription_tier DEFAULT 'Free'::public.subscription_tier,
    stripe_customer_id text,
    email_verified boolean DEFAULT false,
    avatar_url text,
    timezone text DEFAULT 'UTC'::text,
    currency public.currency_type DEFAULT 'USD'::public.currency_type,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    exchange_rate numeric(12,2),
    exchange_rate_updated_at timestamp with time zone,
    CONSTRAINT users_exchange_rate_range CHECK (((exchange_rate IS NULL) OR ((exchange_rate >= (1000)::numeric) AND (exchange_rate <= (1000000)::numeric))))
);


--
-- Name: wallets; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.wallets (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    name text NOT NULL,
    kind text NOT NULL,
    currency public.currency_type NOT NULL,
    opening_balance numeric(16,2) DEFAULT 0 NOT NULL,
    system_created boolean DEFAULT false NOT NULL,
    archived_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT wallets_kind_check CHECK ((kind = ANY (ARRAY['cash'::text, 'salary'::text, 'savings'::text, 'investment'::text]))),
    CONSTRAINT wallets_name_check CHECK ((((char_length(name) >= 1) AND (char_length(name) <= 50)) AND (name = btrim(name)))),
    CONSTRAINT wallets_opening_balance_check CHECK (((opening_balance >= ('-1000000000000'::bigint)::numeric) AND (opening_balance <= ('1000000000000'::bigint)::numeric)))
);


--
-- Name: categories categories_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.categories
    ADD CONSTRAINT categories_pkey PRIMARY KEY (id);


--
-- Name: error_logs error_logs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.error_logs
    ADD CONSTRAINT error_logs_pkey PRIMARY KEY (id);


--
-- Name: goals goals_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.goals
    ADD CONSTRAINT goals_pkey PRIMARY KEY (id);


--
-- Name: goals goals_title_length; Type: CHECK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE public.goals
    ADD CONSTRAINT goals_title_length CHECK ((char_length(title) <= 100)) NOT VALID;


--
-- Name: recurring_transactions recurring_transactions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recurring_transactions
    ADD CONSTRAINT recurring_transactions_pkey PRIMARY KEY (id);


--
-- Name: salaries salaries_name_length; Type: CHECK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE public.salaries
    ADD CONSTRAINT salaries_name_length CHECK ((((salary_name IS NULL) OR (char_length(salary_name) <= 100)) AND ((company_name IS NULL) OR (char_length(company_name) <= 100)))) NOT VALID;


--
-- Name: salaries salaries_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.salaries
    ADD CONSTRAINT salaries_pkey PRIMARY KEY (id);


--
-- Name: salary_allocations salary_allocations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.salary_allocations
    ADD CONSTRAINT salary_allocations_pkey PRIMARY KEY (id);


--
-- Name: subscriptions subscriptions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.subscriptions
    ADD CONSTRAINT subscriptions_pkey PRIMARY KEY (id);


--
-- Name: subscriptions subscriptions_stripe_subscription_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.subscriptions
    ADD CONSTRAINT subscriptions_stripe_subscription_id_key UNIQUE (stripe_subscription_id);


--
-- Name: system_config system_config_key_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.system_config
    ADD CONSTRAINT system_config_key_key UNIQUE (key);


--
-- Name: system_config system_config_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.system_config
    ADD CONSTRAINT system_config_pkey PRIMARY KEY (id);


--
-- Name: transactions transactions_note_length; Type: CHECK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE public.transactions
    ADD CONSTRAINT transactions_note_length CHECK (((note IS NULL) OR (char_length(note) <= 500))) NOT VALID;


--
-- Name: transactions transactions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.transactions
    ADD CONSTRAINT transactions_pkey PRIMARY KEY (id);


--
-- Name: transactions transactions_recurring_date_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.transactions
    ADD CONSTRAINT transactions_recurring_date_key UNIQUE (recurring_id, date);


--
-- Name: salary_allocations unique_salary_category; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.salary_allocations
    ADD CONSTRAINT unique_salary_category UNIQUE (salary_id, category);


--
-- Name: usage_tracking unique_user_metric_period; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.usage_tracking
    ADD CONSTRAINT unique_user_metric_period UNIQUE (user_id, metric, period_start, period_end);


--
-- Name: usage_tracking usage_tracking_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.usage_tracking
    ADD CONSTRAINT usage_tracking_pkey PRIMARY KEY (id);


--
-- Name: user_activity_logs user_activity_logs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_activity_logs
    ADD CONSTRAINT user_activity_logs_pkey PRIMARY KEY (id);


--
-- Name: users users_email_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_email_key UNIQUE (email);


--
-- Name: users users_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);


--
-- Name: users users_stripe_customer_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_stripe_customer_id_key UNIQUE (stripe_customer_id);


--
-- Name: wallets wallets_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.wallets
    ADD CONSTRAINT wallets_pkey PRIMARY KEY (id);


--
-- Name: categories_owner_name_kind_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX categories_owner_name_kind_key ON public.categories USING btree (COALESCE(user_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(name), kind);


--
-- Name: idx_categories_user_kind; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_categories_user_kind ON public.categories USING btree (user_id, kind);


--
-- Name: idx_error_logs_created_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_error_logs_created_at ON public.error_logs USING btree (created_at DESC);


--
-- Name: idx_error_logs_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_error_logs_user_id ON public.error_logs USING btree (user_id);


--
-- Name: idx_goals_deadline; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_goals_deadline ON public.goals USING btree (deadline);


--
-- Name: idx_goals_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_goals_status ON public.goals USING btree (status);


--
-- Name: idx_goals_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_goals_user_id ON public.goals USING btree (user_id);


--
-- Name: idx_goals_user_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_goals_user_status ON public.goals USING btree (user_id, status);


--
-- Name: idx_goals_wallet; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_goals_wallet ON public.goals USING btree (wallet_id) WHERE (wallet_id IS NOT NULL);


--
-- Name: idx_recurring_category; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_recurring_category ON public.recurring_transactions USING btree (category_id) WHERE (category_id IS NOT NULL);


--
-- Name: idx_recurring_to_wallet; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_recurring_to_wallet ON public.recurring_transactions USING btree (to_wallet_id) WHERE (to_wallet_id IS NOT NULL);


--
-- Name: idx_recurring_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_recurring_user ON public.recurring_transactions USING btree (user_id);


--
-- Name: idx_recurring_wallet; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_recurring_wallet ON public.recurring_transactions USING btree (wallet_id) WHERE (wallet_id IS NOT NULL);


--
-- Name: idx_salaries_created_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_salaries_created_at ON public.salaries USING btree (created_at DESC);


--
-- Name: idx_salaries_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_salaries_user_id ON public.salaries USING btree (user_id);


--
-- Name: idx_salaries_wallet; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_salaries_wallet ON public.salaries USING btree (wallet_id) WHERE (wallet_id IS NOT NULL);


--
-- Name: idx_salary_allocations_category; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_salary_allocations_category ON public.salary_allocations USING btree (category);


--
-- Name: idx_salary_allocations_salary_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_salary_allocations_salary_id ON public.salary_allocations USING btree (salary_id);


--
-- Name: idx_subscriptions_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_subscriptions_status ON public.subscriptions USING btree (status);


--
-- Name: idx_subscriptions_tier; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_subscriptions_tier ON public.subscriptions USING btree (tier);


--
-- Name: idx_subscriptions_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_subscriptions_user_id ON public.subscriptions USING btree (user_id);


--
-- Name: idx_transactions_category_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_transactions_category_id ON public.transactions USING btree (category_id);


--
-- Name: idx_transactions_date; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_transactions_date ON public.transactions USING btree (date DESC);


--
-- Name: idx_transactions_salary; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_transactions_salary ON public.transactions USING btree (salary_id, date) WHERE (salary_id IS NOT NULL);


--
-- Name: idx_transactions_to_wallet; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_transactions_to_wallet ON public.transactions USING btree (to_wallet_id, date) WHERE (to_wallet_id IS NOT NULL);


--
-- Name: idx_transactions_type; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_transactions_type ON public.transactions USING btree (type);


--
-- Name: idx_transactions_user_created_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_transactions_user_created_at ON public.transactions USING btree (user_id, created_at);


--
-- Name: idx_transactions_user_date; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_transactions_user_date ON public.transactions USING btree (user_id, date DESC);


--
-- Name: idx_transactions_user_date_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_transactions_user_date_id ON public.transactions USING btree (user_id, date DESC, id DESC);


--
-- Name: idx_transactions_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_transactions_user_id ON public.transactions USING btree (user_id);


--
-- Name: idx_transactions_user_type_date; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_transactions_user_type_date ON public.transactions USING btree (user_id, type, date);


--
-- Name: idx_transactions_wallet; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_transactions_wallet ON public.transactions USING btree (wallet_id, date);


--
-- Name: idx_usage_tracking_period; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_usage_tracking_period ON public.usage_tracking USING btree (period_start DESC);


--
-- Name: idx_usage_tracking_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_usage_tracking_user_id ON public.usage_tracking USING btree (user_id);


--
-- Name: idx_user_activity_logs_created_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_user_activity_logs_created_at ON public.user_activity_logs USING btree (created_at DESC);


--
-- Name: idx_user_activity_logs_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_user_activity_logs_user_id ON public.user_activity_logs USING btree (user_id);


--
-- Name: idx_wallets_user_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_wallets_user_created ON public.wallets USING btree (user_id, created_at);


--
-- Name: recurring_one_per_salary; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX recurring_one_per_salary ON public.recurring_transactions USING btree (salary_id) WHERE (salary_id IS NOT NULL);


--
-- Name: wallets_user_name_active_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX wallets_user_name_active_key ON public.wallets USING btree (user_id, lower(name)) WHERE (archived_at IS NULL);


--
-- Name: goals apply_goal_wallet_trigger; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER apply_goal_wallet_trigger BEFORE INSERT OR UPDATE ON public.goals FOR EACH ROW EXECUTE FUNCTION public.apply_goal_wallet();


--
-- Name: recurring_transactions check_recurring_refs_trigger; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER check_recurring_refs_trigger BEFORE INSERT OR UPDATE OF user_id, wallet_id, to_wallet_id, category_id, salary_id ON public.recurring_transactions FOR EACH ROW EXECUTE FUNCTION public.check_recurring_refs();


--
-- Name: transactions check_transaction_recurring_trigger; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER check_transaction_recurring_trigger BEFORE INSERT OR UPDATE OF recurring_id, user_id ON public.transactions FOR EACH ROW WHEN ((new.recurring_id IS NOT NULL)) EXECUTE FUNCTION public.check_transaction_recurring();


--
-- Name: goals derive_goal_status_trigger; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER derive_goal_status_trigger BEFORE INSERT OR UPDATE ON public.goals FOR EACH ROW EXECUTE FUNCTION public.derive_goal_status();


--
-- Name: salary_allocations enforce_allocation_rules_trigger; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER enforce_allocation_rules_trigger BEFORE INSERT OR UPDATE ON public.salary_allocations FOR EACH ROW EXECUTE FUNCTION public.enforce_allocation_rules();


--
-- Name: categories enforce_custom_category_plan_trigger; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER enforce_custom_category_plan_trigger BEFORE INSERT ON public.categories FOR EACH ROW EXECUTE FUNCTION public.enforce_custom_category_plan();


--
-- Name: goals enforce_plan_limit_trigger; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER enforce_plan_limit_trigger BEFORE INSERT ON public.goals FOR EACH ROW EXECUTE FUNCTION public.enforce_plan_limit();


--
-- Name: salaries enforce_plan_limit_trigger; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER enforce_plan_limit_trigger BEFORE INSERT ON public.salaries FOR EACH ROW EXECUTE FUNCTION public.enforce_plan_limit();


--
-- Name: transactions enforce_plan_limit_trigger; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER enforce_plan_limit_trigger BEFORE INSERT ON public.transactions FOR EACH ROW EXECUTE FUNCTION public.enforce_plan_limit();


--
-- Name: wallets enforce_wallet_rules_trigger; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER enforce_wallet_rules_trigger BEFORE INSERT OR UPDATE ON public.wallets FOR EACH ROW EXECUTE FUNCTION public.enforce_wallet_rules();


--
-- Name: transactions keep_transaction_created_at_trigger; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER keep_transaction_created_at_trigger BEFORE UPDATE ON public.transactions FOR EACH ROW EXECUTE FUNCTION public.keep_transaction_created_at();


--
-- Name: users protect_user_columns_trigger; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER protect_user_columns_trigger BEFORE UPDATE ON public.users FOR EACH ROW EXECUTE FUNCTION public.protect_user_columns();


--
-- Name: salaries recompute_allocations_trigger; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER recompute_allocations_trigger AFTER UPDATE OF base_salary, currency ON public.salaries FOR EACH ROW EXECUTE FUNCTION public.recompute_allocations_on_salary_change();


--
-- Name: users stamp_exchange_rate_trigger; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER stamp_exchange_rate_trigger BEFORE UPDATE ON public.users FOR EACH ROW EXECUTE FUNCTION public.stamp_exchange_rate();


--
-- Name: salary_allocations sync_allocation_category_trigger; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER sync_allocation_category_trigger BEFORE INSERT OR UPDATE ON public.salary_allocations FOR EACH ROW EXECUTE FUNCTION public.sync_allocation_category();


--
-- Name: salaries trg_salaries_wallet; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_salaries_wallet BEFORE INSERT OR UPDATE OF wallet_id, currency ON public.salaries FOR EACH ROW EXECUTE FUNCTION public.enforce_salary_wallet();


--
-- Name: transactions trg_transactions_category; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_transactions_category BEFORE INSERT OR UPDATE ON public.transactions FOR EACH ROW EXECUTE FUNCTION public.sync_transaction_category();


--
-- Name: transactions trg_transactions_goal_sync; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_transactions_goal_sync AFTER INSERT OR DELETE OR UPDATE ON public.transactions FOR EACH ROW EXECUTE FUNCTION public.sync_goals_from_transactions();


--
-- Name: transactions trg_transactions_wallet; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_transactions_wallet BEFORE INSERT OR UPDATE ON public.transactions FOR EACH ROW EXECUTE FUNCTION public.apply_transaction_wallet_rules();


--
-- Name: wallets trg_wallets_goal_currency; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_wallets_goal_currency BEFORE UPDATE OF currency ON public.wallets FOR EACH ROW EXECUTE FUNCTION public.keep_goal_wallet_currency();


--
-- Name: wallets trg_wallets_goal_sync; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_wallets_goal_sync AFTER UPDATE OF opening_balance ON public.wallets FOR EACH ROW EXECUTE FUNCTION public.sync_goals_from_wallet();


--
-- Name: goals update_goals_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_goals_updated_at BEFORE UPDATE ON public.goals FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: salaries update_salaries_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_salaries_updated_at BEFORE UPDATE ON public.salaries FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: salary_allocations update_salary_allocations_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_salary_allocations_updated_at BEFORE UPDATE ON public.salary_allocations FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: subscriptions update_subscriptions_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_subscriptions_updated_at BEFORE UPDATE ON public.subscriptions FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: system_config update_system_config_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_system_config_updated_at BEFORE UPDATE ON public.system_config FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: transactions update_transactions_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_transactions_updated_at BEFORE UPDATE ON public.transactions FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: users update_users_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_users_updated_at BEFORE UPDATE ON public.users FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: wallets update_wallets_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_wallets_updated_at BEFORE UPDATE ON public.wallets FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: categories categories_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.categories
    ADD CONSTRAINT categories_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: error_logs error_logs_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.error_logs
    ADD CONSTRAINT error_logs_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: goals goals_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.goals
    ADD CONSTRAINT goals_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: goals goals_wallet_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.goals
    ADD CONSTRAINT goals_wallet_id_fkey FOREIGN KEY (wallet_id) REFERENCES public.wallets(id) ON DELETE SET NULL;


--
-- Name: recurring_transactions recurring_transactions_category_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recurring_transactions
    ADD CONSTRAINT recurring_transactions_category_id_fkey FOREIGN KEY (category_id) REFERENCES public.categories(id) ON DELETE CASCADE;


--
-- Name: recurring_transactions recurring_transactions_salary_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recurring_transactions
    ADD CONSTRAINT recurring_transactions_salary_id_fkey FOREIGN KEY (salary_id) REFERENCES public.salaries(id) ON DELETE CASCADE;


--
-- Name: recurring_transactions recurring_transactions_to_wallet_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recurring_transactions
    ADD CONSTRAINT recurring_transactions_to_wallet_id_fkey FOREIGN KEY (to_wallet_id) REFERENCES public.wallets(id) ON DELETE CASCADE;


--
-- Name: recurring_transactions recurring_transactions_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recurring_transactions
    ADD CONSTRAINT recurring_transactions_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: recurring_transactions recurring_transactions_wallet_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recurring_transactions
    ADD CONSTRAINT recurring_transactions_wallet_id_fkey FOREIGN KEY (wallet_id) REFERENCES public.wallets(id) ON DELETE CASCADE;


--
-- Name: salaries salaries_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.salaries
    ADD CONSTRAINT salaries_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: salaries salaries_wallet_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.salaries
    ADD CONSTRAINT salaries_wallet_id_fkey FOREIGN KEY (wallet_id) REFERENCES public.wallets(id);


--
-- Name: salary_allocations salary_allocations_category_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.salary_allocations
    ADD CONSTRAINT salary_allocations_category_id_fkey FOREIGN KEY (category_id) REFERENCES public.categories(id);


--
-- Name: salary_allocations salary_allocations_salary_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.salary_allocations
    ADD CONSTRAINT salary_allocations_salary_id_fkey FOREIGN KEY (salary_id) REFERENCES public.salaries(id) ON DELETE CASCADE;


--
-- Name: subscriptions subscriptions_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.subscriptions
    ADD CONSTRAINT subscriptions_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: transactions transactions_category_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.transactions
    ADD CONSTRAINT transactions_category_id_fkey FOREIGN KEY (category_id) REFERENCES public.categories(id);


--
-- Name: transactions transactions_recurring_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.transactions
    ADD CONSTRAINT transactions_recurring_id_fkey FOREIGN KEY (recurring_id) REFERENCES public.recurring_transactions(id) ON DELETE SET NULL;


--
-- Name: transactions transactions_salary_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.transactions
    ADD CONSTRAINT transactions_salary_id_fkey FOREIGN KEY (salary_id) REFERENCES public.salaries(id) ON DELETE SET NULL;


--
-- Name: transactions transactions_to_wallet_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.transactions
    ADD CONSTRAINT transactions_to_wallet_id_fkey FOREIGN KEY (to_wallet_id) REFERENCES public.wallets(id);


--
-- Name: transactions transactions_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.transactions
    ADD CONSTRAINT transactions_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: transactions transactions_wallet_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.transactions
    ADD CONSTRAINT transactions_wallet_id_fkey FOREIGN KEY (wallet_id) REFERENCES public.wallets(id);


--
-- Name: usage_tracking usage_tracking_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.usage_tracking
    ADD CONSTRAINT usage_tracking_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: user_activity_logs user_activity_logs_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_activity_logs
    ADD CONSTRAINT user_activity_logs_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: users users_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: wallets wallets_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.wallets
    ADD CONSTRAINT wallets_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: categories; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;

--
-- Name: categories categories_delete_own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY categories_delete_own ON public.categories FOR DELETE TO authenticated USING ((user_id = auth.uid()));


--
-- Name: categories categories_insert_own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY categories_insert_own ON public.categories FOR INSERT TO authenticated WITH CHECK ((user_id = auth.uid()));


--
-- Name: categories categories_select_own_or_system; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY categories_select_own_or_system ON public.categories FOR SELECT TO authenticated USING (((user_id IS NULL) OR (user_id = auth.uid())));


--
-- Name: error_logs; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.error_logs ENABLE ROW LEVEL SECURITY;

--
-- Name: goals; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.goals ENABLE ROW LEVEL SECURITY;

--
-- Name: goals goals_delete_own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY goals_delete_own ON public.goals FOR DELETE TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid)));


--
-- Name: goals goals_insert_own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY goals_insert_own ON public.goals FOR INSERT TO authenticated WITH CHECK ((user_id = ( SELECT auth.uid() AS uid)));


--
-- Name: goals goals_select_own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY goals_select_own ON public.goals FOR SELECT TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid)));


--
-- Name: goals goals_update_own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY goals_update_own ON public.goals FOR UPDATE TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid))) WITH CHECK ((user_id = ( SELECT auth.uid() AS uid)));


--
-- Name: recurring_transactions recurring_delete_own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY recurring_delete_own ON public.recurring_transactions FOR DELETE TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid)));


--
-- Name: recurring_transactions recurring_insert_own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY recurring_insert_own ON public.recurring_transactions FOR INSERT TO authenticated WITH CHECK ((user_id = ( SELECT auth.uid() AS uid)));


--
-- Name: recurring_transactions recurring_select_own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY recurring_select_own ON public.recurring_transactions FOR SELECT TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid)));


--
-- Name: recurring_transactions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.recurring_transactions ENABLE ROW LEVEL SECURITY;

--
-- Name: recurring_transactions recurring_update_own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY recurring_update_own ON public.recurring_transactions FOR UPDATE TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid))) WITH CHECK ((user_id = ( SELECT auth.uid() AS uid)));


--
-- Name: salaries; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.salaries ENABLE ROW LEVEL SECURITY;

--
-- Name: salaries salaries_delete_own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY salaries_delete_own ON public.salaries FOR DELETE TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid)));


--
-- Name: salaries salaries_insert_own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY salaries_insert_own ON public.salaries FOR INSERT TO authenticated WITH CHECK ((user_id = ( SELECT auth.uid() AS uid)));


--
-- Name: salaries salaries_select_own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY salaries_select_own ON public.salaries FOR SELECT TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid)));


--
-- Name: salaries salaries_update_own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY salaries_update_own ON public.salaries FOR UPDATE TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid))) WITH CHECK ((user_id = ( SELECT auth.uid() AS uid)));


--
-- Name: salary_allocations; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.salary_allocations ENABLE ROW LEVEL SECURITY;

--
-- Name: salary_allocations salary_allocations_delete_own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY salary_allocations_delete_own ON public.salary_allocations FOR DELETE TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.salaries s
  WHERE ((s.id = salary_allocations.salary_id) AND (s.user_id = ( SELECT auth.uid() AS uid))))));


--
-- Name: salary_allocations salary_allocations_insert_own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY salary_allocations_insert_own ON public.salary_allocations FOR INSERT TO authenticated WITH CHECK ((EXISTS ( SELECT 1
   FROM public.salaries s
  WHERE ((s.id = salary_allocations.salary_id) AND (s.user_id = ( SELECT auth.uid() AS uid))))));


--
-- Name: salary_allocations salary_allocations_select_own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY salary_allocations_select_own ON public.salary_allocations FOR SELECT TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.salaries s
  WHERE ((s.id = salary_allocations.salary_id) AND (s.user_id = ( SELECT auth.uid() AS uid))))));


--
-- Name: salary_allocations salary_allocations_update_own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY salary_allocations_update_own ON public.salary_allocations FOR UPDATE TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.salaries s
  WHERE ((s.id = salary_allocations.salary_id) AND (s.user_id = ( SELECT auth.uid() AS uid)))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM public.salaries s
  WHERE ((s.id = salary_allocations.salary_id) AND (s.user_id = ( SELECT auth.uid() AS uid))))));


--
-- Name: subscriptions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;

--
-- Name: subscriptions subscriptions_select_own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY subscriptions_select_own ON public.subscriptions FOR SELECT TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid)));


--
-- Name: system_config; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.system_config ENABLE ROW LEVEL SECURITY;

--
-- Name: system_config system_config_select_authenticated; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY system_config_select_authenticated ON public.system_config FOR SELECT TO authenticated USING (true);


--
-- Name: transactions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;

--
-- Name: transactions transactions_delete_own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY transactions_delete_own ON public.transactions FOR DELETE TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid)));


--
-- Name: transactions transactions_insert_own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY transactions_insert_own ON public.transactions FOR INSERT TO authenticated WITH CHECK ((user_id = ( SELECT auth.uid() AS uid)));


--
-- Name: transactions transactions_select_own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY transactions_select_own ON public.transactions FOR SELECT TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid)));


--
-- Name: transactions transactions_update_own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY transactions_update_own ON public.transactions FOR UPDATE TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid))) WITH CHECK ((user_id = ( SELECT auth.uid() AS uid)));


--
-- Name: usage_tracking; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.usage_tracking ENABLE ROW LEVEL SECURITY;

--
-- Name: usage_tracking usage_tracking_select_own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY usage_tracking_select_own ON public.usage_tracking FOR SELECT TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid)));


--
-- Name: user_activity_logs; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.user_activity_logs ENABLE ROW LEVEL SECURITY;

--
-- Name: user_activity_logs user_activity_logs_select_own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY user_activity_logs_select_own ON public.user_activity_logs FOR SELECT TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid)));


--
-- Name: users; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;

--
-- Name: users users_insert_own_default; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY users_insert_own_default ON public.users FOR INSERT TO authenticated WITH CHECK (((id = ( SELECT auth.uid() AS uid)) AND (email = ( SELECT (auth.jwt() ->> 'email'::text))) AND (subscription_tier = 'Free'::public.subscription_tier) AND (stripe_customer_id IS NULL) AND (COALESCE(email_verified, false) = false)));


--
-- Name: users users_select_own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY users_select_own ON public.users FOR SELECT TO authenticated USING ((id = ( SELECT auth.uid() AS uid)));


--
-- Name: users users_update_own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY users_update_own ON public.users FOR UPDATE TO authenticated USING ((id = ( SELECT auth.uid() AS uid))) WITH CHECK ((id = ( SELECT auth.uid() AS uid)));


--
-- Name: wallets; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.wallets ENABLE ROW LEVEL SECURITY;

--
-- Name: wallets wallets_delete_own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY wallets_delete_own ON public.wallets FOR DELETE TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid)));


--
-- Name: wallets wallets_insert_own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY wallets_insert_own ON public.wallets FOR INSERT TO authenticated WITH CHECK ((user_id = ( SELECT auth.uid() AS uid)));


--
-- Name: wallets wallets_select_own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY wallets_select_own ON public.wallets FOR SELECT TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid)));


--
-- Name: wallets wallets_update_own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY wallets_update_own ON public.wallets FOR UPDATE TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid))) WITH CHECK ((user_id = ( SELECT auth.uid() AS uid)));


--
-- Name: SCHEMA public; Type: ACL; Schema: -; Owner: -
--

GRANT USAGE ON SCHEMA public TO postgres;
GRANT USAGE ON SCHEMA public TO anon;
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT USAGE ON SCHEMA public TO service_role;


--
-- Name: FUNCTION apply_goal_wallet(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.apply_goal_wallet() TO anon;
GRANT ALL ON FUNCTION public.apply_goal_wallet() TO authenticated;
GRANT ALL ON FUNCTION public.apply_goal_wallet() TO service_role;


--
-- Name: FUNCTION apply_transaction_wallet_rules(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.apply_transaction_wallet_rules() TO anon;
GRANT ALL ON FUNCTION public.apply_transaction_wallet_rules() TO authenticated;
GRANT ALL ON FUNCTION public.apply_transaction_wallet_rules() TO service_role;


--
-- Name: FUNCTION check_recurring_refs(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.check_recurring_refs() TO anon;
GRANT ALL ON FUNCTION public.check_recurring_refs() TO authenticated;
GRANT ALL ON FUNCTION public.check_recurring_refs() TO service_role;


--
-- Name: FUNCTION check_transaction_recurring(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.check_transaction_recurring() TO anon;
GRANT ALL ON FUNCTION public.check_transaction_recurring() TO authenticated;
GRANT ALL ON FUNCTION public.check_transaction_recurring() TO service_role;


--
-- Name: FUNCTION default_wallet_id(p_user uuid, p_currency public.currency_type, p_savings boolean); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.default_wallet_id(p_user uuid, p_currency public.currency_type, p_savings boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.default_wallet_id(p_user uuid, p_currency public.currency_type, p_savings boolean) TO authenticated;
GRANT ALL ON FUNCTION public.default_wallet_id(p_user uuid, p_currency public.currency_type, p_savings boolean) TO service_role;


--
-- Name: FUNCTION derive_goal_status(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.derive_goal_status() TO anon;
GRANT ALL ON FUNCTION public.derive_goal_status() TO authenticated;
GRANT ALL ON FUNCTION public.derive_goal_status() TO service_role;


--
-- Name: FUNCTION enforce_allocation_rules(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.enforce_allocation_rules() TO anon;
GRANT ALL ON FUNCTION public.enforce_allocation_rules() TO authenticated;
GRANT ALL ON FUNCTION public.enforce_allocation_rules() TO service_role;


--
-- Name: FUNCTION enforce_custom_category_plan(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.enforce_custom_category_plan() TO anon;
GRANT ALL ON FUNCTION public.enforce_custom_category_plan() TO authenticated;
GRANT ALL ON FUNCTION public.enforce_custom_category_plan() TO service_role;


--
-- Name: FUNCTION enforce_plan_limit(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.enforce_plan_limit() TO anon;
GRANT ALL ON FUNCTION public.enforce_plan_limit() TO authenticated;
GRANT ALL ON FUNCTION public.enforce_plan_limit() TO service_role;


--
-- Name: FUNCTION enforce_salary_wallet(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.enforce_salary_wallet() TO anon;
GRANT ALL ON FUNCTION public.enforce_salary_wallet() TO authenticated;
GRANT ALL ON FUNCTION public.enforce_salary_wallet() TO service_role;


--
-- Name: FUNCTION enforce_wallet_rules(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.enforce_wallet_rules() TO anon;
GRANT ALL ON FUNCTION public.enforce_wallet_rules() TO authenticated;
GRANT ALL ON FUNCTION public.enforce_wallet_rules() TO service_role;


--
-- Name: FUNCTION expense_category_for_label(p_user uuid, p_label text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.expense_category_for_label(p_user uuid, p_label text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.expense_category_for_label(p_user uuid, p_label text) TO authenticated;
GRANT ALL ON FUNCTION public.expense_category_for_label(p_user uuid, p_label text) TO service_role;


--
-- Name: FUNCTION get_transaction_aggregates(p_from date, p_to date, p_bucket text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.get_transaction_aggregates(p_from date, p_to date, p_bucket text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.get_transaction_aggregates(p_from date, p_to date, p_bucket text) TO authenticated;
GRANT ALL ON FUNCTION public.get_transaction_aggregates(p_from date, p_to date, p_bucket text) TO service_role;


--
-- Name: FUNCTION get_wallet_balances(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.get_wallet_balances() FROM PUBLIC;
GRANT ALL ON FUNCTION public.get_wallet_balances() TO authenticated;
GRANT ALL ON FUNCTION public.get_wallet_balances() TO service_role;


--
-- Name: FUNCTION get_wallet_flow(p_wallet uuid, p_from date, p_to date); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.get_wallet_flow(p_wallet uuid, p_from date, p_to date) FROM PUBLIC;
GRANT ALL ON FUNCTION public.get_wallet_flow(p_wallet uuid, p_from date, p_to date) TO authenticated;
GRANT ALL ON FUNCTION public.get_wallet_flow(p_wallet uuid, p_from date, p_to date) TO service_role;


--
-- Name: FUNCTION handle_new_user(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.handle_new_user() TO anon;
GRANT ALL ON FUNCTION public.handle_new_user() TO authenticated;
GRANT ALL ON FUNCTION public.handle_new_user() TO service_role;


--
-- Name: FUNCTION is_trusted_context(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.is_trusted_context() TO anon;
GRANT ALL ON FUNCTION public.is_trusted_context() TO authenticated;
GRANT ALL ON FUNCTION public.is_trusted_context() TO service_role;


--
-- Name: FUNCTION keep_goal_wallet_currency(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.keep_goal_wallet_currency() TO anon;
GRANT ALL ON FUNCTION public.keep_goal_wallet_currency() TO authenticated;
GRANT ALL ON FUNCTION public.keep_goal_wallet_currency() TO service_role;


--
-- Name: FUNCTION keep_transaction_created_at(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.keep_transaction_created_at() TO anon;
GRANT ALL ON FUNCTION public.keep_transaction_created_at() TO authenticated;
GRANT ALL ON FUNCTION public.keep_transaction_created_at() TO service_role;


--
-- Name: FUNCTION plan_limit(p_tier public.subscription_tier, p_resource text); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.plan_limit(p_tier public.subscription_tier, p_resource text) TO anon;
GRANT ALL ON FUNCTION public.plan_limit(p_tier public.subscription_tier, p_resource text) TO authenticated;
GRANT ALL ON FUNCTION public.plan_limit(p_tier public.subscription_tier, p_resource text) TO service_role;


--
-- Name: FUNCTION protect_user_columns(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.protect_user_columns() TO anon;
GRANT ALL ON FUNCTION public.protect_user_columns() TO authenticated;
GRANT ALL ON FUNCTION public.protect_user_columns() TO service_role;


--
-- Name: FUNCTION recompute_allocations_on_salary_change(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.recompute_allocations_on_salary_change() TO anon;
GRANT ALL ON FUNCTION public.recompute_allocations_on_salary_change() TO authenticated;
GRANT ALL ON FUNCTION public.recompute_allocations_on_salary_change() TO service_role;


--
-- Name: FUNCTION rls_auto_enable(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.rls_auto_enable() TO anon;
GRANT ALL ON FUNCTION public.rls_auto_enable() TO authenticated;
GRANT ALL ON FUNCTION public.rls_auto_enable() TO service_role;


--
-- Name: FUNCTION stamp_exchange_rate(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.stamp_exchange_rate() TO anon;
GRANT ALL ON FUNCTION public.stamp_exchange_rate() TO authenticated;
GRANT ALL ON FUNCTION public.stamp_exchange_rate() TO service_role;


--
-- Name: FUNCTION sync_allocation_category(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.sync_allocation_category() TO anon;
GRANT ALL ON FUNCTION public.sync_allocation_category() TO authenticated;
GRANT ALL ON FUNCTION public.sync_allocation_category() TO service_role;


--
-- Name: FUNCTION sync_goals_from_transactions(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.sync_goals_from_transactions() TO anon;
GRANT ALL ON FUNCTION public.sync_goals_from_transactions() TO authenticated;
GRANT ALL ON FUNCTION public.sync_goals_from_transactions() TO service_role;


--
-- Name: FUNCTION sync_goals_from_wallet(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.sync_goals_from_wallet() TO anon;
GRANT ALL ON FUNCTION public.sync_goals_from_wallet() TO authenticated;
GRANT ALL ON FUNCTION public.sync_goals_from_wallet() TO service_role;


--
-- Name: FUNCTION sync_transaction_category(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.sync_transaction_category() TO anon;
GRANT ALL ON FUNCTION public.sync_transaction_category() TO authenticated;
GRANT ALL ON FUNCTION public.sync_transaction_category() TO service_role;


--
-- Name: FUNCTION update_updated_at_column(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.update_updated_at_column() TO anon;
GRANT ALL ON FUNCTION public.update_updated_at_column() TO authenticated;
GRANT ALL ON FUNCTION public.update_updated_at_column() TO service_role;


--
-- Name: FUNCTION user_tier(p_user uuid); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.user_tier(p_user uuid) TO anon;
GRANT ALL ON FUNCTION public.user_tier(p_user uuid) TO authenticated;
GRANT ALL ON FUNCTION public.user_tier(p_user uuid) TO service_role;


--
-- Name: FUNCTION wallet_balance(p_wallet uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.wallet_balance(p_wallet uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.wallet_balance(p_wallet uuid) TO authenticated;
GRANT ALL ON FUNCTION public.wallet_balance(p_wallet uuid) TO service_role;


--
-- Name: TABLE categories; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,MAINTAIN ON TABLE public.categories TO authenticated;
GRANT ALL ON TABLE public.categories TO service_role;


--
-- Name: TABLE error_logs; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.error_logs TO service_role;


--
-- Name: TABLE goals; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE public.goals TO authenticated;
GRANT ALL ON TABLE public.goals TO service_role;


--
-- Name: TABLE recurring_transactions; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.recurring_transactions TO authenticated;
GRANT ALL ON TABLE public.recurring_transactions TO service_role;


--
-- Name: TABLE salaries; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE public.salaries TO authenticated;
GRANT ALL ON TABLE public.salaries TO service_role;


--
-- Name: TABLE salary_allocations; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE public.salary_allocations TO authenticated;
GRANT ALL ON TABLE public.salary_allocations TO service_role;


--
-- Name: TABLE subscriptions; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,MAINTAIN ON TABLE public.subscriptions TO authenticated;
GRANT ALL ON TABLE public.subscriptions TO service_role;


--
-- Name: TABLE system_config; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,MAINTAIN ON TABLE public.system_config TO authenticated;
GRANT ALL ON TABLE public.system_config TO service_role;


--
-- Name: TABLE transactions; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE public.transactions TO authenticated;
GRANT ALL ON TABLE public.transactions TO service_role;


--
-- Name: TABLE usage_tracking; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,MAINTAIN ON TABLE public.usage_tracking TO authenticated;
GRANT ALL ON TABLE public.usage_tracking TO service_role;


--
-- Name: TABLE user_activity_logs; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,MAINTAIN ON TABLE public.user_activity_logs TO authenticated;
GRANT ALL ON TABLE public.user_activity_logs TO service_role;


--
-- Name: TABLE users; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,MAINTAIN,UPDATE ON TABLE public.users TO authenticated;
GRANT ALL ON TABLE public.users TO service_role;


--
-- Name: TABLE wallets; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE public.wallets TO authenticated;
GRANT ALL ON TABLE public.wallets TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR SEQUENCES; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR SEQUENCES; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON SEQUENCES TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON SEQUENCES TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON SEQUENCES TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR FUNCTIONS; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON FUNCTIONS TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON FUNCTIONS TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON FUNCTIONS TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR FUNCTIONS; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON FUNCTIONS TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON FUNCTIONS TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON FUNCTIONS TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR TABLES; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR TABLES; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON TABLES TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON TABLES TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON TABLES TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON TABLES TO service_role;


--
-- PostgreSQL database dump complete
--

\unrestrict Sin6gICeQ32EzKen79CAEyyt8dw5ToS3Tu8sKXG8by2z47y2nb5o4hQT3yKdlia

