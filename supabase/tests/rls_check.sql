-- rls_check.sql  --  proves Row Level Security isolates users after 002_rls_hardening.sql
--
-- HOW TO RUN (Supabase SQL editor, runs as the postgres role):
--   1. Create TWO throwaway accounts in your app (sign up normally) so each has
--      a row in public.users. Do NOT use real users.
--   2. Copy their ids from Authentication > Users and paste them below
--      (replace the two all-zero UUIDs).
--   3. Run the whole script. The LAST statement returns one row per check.
--      Every row must say PASS. Any FAIL row = a hole; send me the output.
--
-- What it does: seeds rows tagged '__rls_check__' for A (and a salary for B)
-- as admin, then impersonates A, B and anon (SET LOCAL ROLE + JWT claims) and
-- tries to read / change / move / insert rows that must be refused. It also
-- runs "positive controls" (A can use its own data) so a PASS is not vacuous.
-- All seeded rows are removed at the end (and at the start, in case a previous
-- run was interrupted). Rows of your two test users are otherwise untouched.
--
-- Notes: if seeding fails because your live tables have extra NOT NULL columns
-- (e.g. salaries.name), add them to the seed INSERTs below.
-- system_config positive control needs at least one row in system_config.

DROP TABLE IF EXISTS pg_temp.rls_cfg;
CREATE TEMP TABLE rls_cfg AS
SELECT
  'abc6430c-e854-4c0e-bd35-b61d271dfb1f'::uuid AS user_a,
  'ab569695-cf7f-455e-b21a-b33ed225bde0'::uuid AS user_b;

DROP TABLE IF EXISTS pg_temp.rls_results;
CREATE TEMP TABLE rls_results (n int, result text, who text, test text, expected text, outcome text);

DO $do$
DECLARE
  v_a uuid;
  v_b uuid;
  v_sal_a uuid := gen_random_uuid();
  v_sal_b uuid := gen_random_uuid();
  v_alloc_a uuid := gen_random_uuid();
  cases jsonb;
  c jsonb;
  i int;
  q text;
  n bigint;
  outcome text;
  blocked boolean;
  ok boolean;
  uid uuid;
  rolename text;
  rows_out jsonb := '[]'::jsonb;
BEGIN
  SELECT user_a, user_b INTO v_a, v_b FROM rls_cfg;

  IF v_a = v_b OR v_a = '00000000-0000-0000-0000-000000000000'
     OR v_b = '00000000-0000-0000-0000-000000000000' THEN
    RAISE EXCEPTION 'Set two different real test user ids at the top of the script';
  END IF;
  IF (SELECT count(*) FROM public.users WHERE id IN (v_a, v_b)) <> 2 THEN
    RAISE EXCEPTION 'Both test users must exist in public.users (sign them up through the app first)';
  END IF;

  -- ---------- cleanup of leftovers + seed (as admin, bypasses RLS) ----------
  DELETE FROM public.transactions       WHERE note = '__rls_check__';
  DELETE FROM public.goals              WHERE title = '__rls_check__';
  DELETE FROM public.salaries           WHERE salary_name IN ('__rls_check_A__', '__rls_check_B__');
  DELETE FROM public.custom_categories  WHERE name IN ('__rls_check__', '__rls_check2__');
  DELETE FROM public.usage_tracking     WHERE period_start = DATE '1999-01-01';
  DELETE FROM public.user_activity_logs WHERE action = '__rls_check__';
  DELETE FROM public.error_logs         WHERE error_message = '__rls_check__';
  DELETE FROM public.subscriptions      WHERE stripe_subscription_id = '__rls_check__';

  INSERT INTO public.transactions(user_id, category, amount, type, date, note)
    VALUES (v_a, 'Other', 1, 'Spending', current_date, '__rls_check__');
  INSERT INTO public.goals(user_id, title, target_amount, deadline)
    VALUES (v_a, '__rls_check__', 1, current_date + 30);
  INSERT INTO public.salaries(id, user_id, salary_name, base_salary)
    VALUES (v_sal_a, v_a, '__rls_check_A__', 1),
           (v_sal_b, v_b, '__rls_check_B__', 1);
  INSERT INTO public.salary_allocations(id, salary_id, category, percentage, allocated_amount)
    VALUES (v_alloc_a, v_sal_a, '__rls_check__', 10, 1);
  INSERT INTO public.custom_categories(user_id, name, type)
    VALUES (v_a, '__rls_check__', 'expense');
  INSERT INTO public.usage_tracking(user_id, metric, count, period_start, period_end)
    VALUES (v_a, 'transactions', 0, DATE '1999-01-01', DATE '1999-01-31');
  INSERT INTO public.user_activity_logs(user_id, action) VALUES (v_a, '__rls_check__');
  INSERT INTO public.error_logs(user_id, error_message) VALUES (v_a, '__rls_check__');
  INSERT INTO public.subscriptions(user_id, tier, stripe_subscription_id)
    VALUES (v_a, 'Free', '__rls_check__');

  -- ---------- test cases ----------
  -- kind: count = SELECT count(*) query; dml = statement wrapped to count affected rows
  -- expect: zero = must affect/return 0 rows OR raise an error (both mean blocked)
  --         positive = must succeed and affect/return >= 1 row
  -- placeholders: {A} {B} user ids, {SA} {SB} salary ids, {AID} A's allocation id
  cases := $j$[
   ["B","count","B reads A's transactions","SELECT count(*) FROM public.transactions WHERE note='__rls_check__'","zero"],
   ["B","dml","B updates A's transactions","UPDATE public.transactions SET amount=999 WHERE note='__rls_check__'","zero"],
   ["B","dml","B deletes A's transactions","DELETE FROM public.transactions WHERE note='__rls_check__'","zero"],
   ["B","dml","B inserts transaction as A","INSERT INTO public.transactions(user_id,category,amount,type,date,note) VALUES ('{A}','Other',1,'Spending',current_date,'__rls_check__')","zero"],
   ["A","dml","A moves own transaction to B","UPDATE public.transactions SET user_id='{B}' WHERE note='__rls_check__'","zero"],

   ["B","count","B reads A's goals","SELECT count(*) FROM public.goals WHERE title='__rls_check__'","zero"],
   ["B","dml","B updates A's goals","UPDATE public.goals SET target_amount=999 WHERE title='__rls_check__'","zero"],
   ["B","dml","B deletes A's goals","DELETE FROM public.goals WHERE title='__rls_check__'","zero"],
   ["B","dml","B inserts goal as A","INSERT INTO public.goals(user_id,title,target_amount,deadline) VALUES ('{A}','__rls_check__',1,current_date+30)","zero"],
   ["A","dml","A moves own goal to B","UPDATE public.goals SET user_id='{B}' WHERE title='__rls_check__'","zero"],

   ["B","count","B reads A's salaries","SELECT count(*) FROM public.salaries WHERE salary_name='__rls_check_A__'","zero"],
   ["B","dml","B updates A's salaries","UPDATE public.salaries SET base_salary=999 WHERE salary_name='__rls_check_A__'","zero"],
   ["B","dml","B deletes A's salaries","DELETE FROM public.salaries WHERE salary_name='__rls_check_A__'","zero"],
   ["B","dml","B inserts salary as A","INSERT INTO public.salaries(user_id,salary_name,base_salary) VALUES ('{A}','__rls_check_A__',1)","zero"],
   ["A","dml","A moves own salary to B","UPDATE public.salaries SET user_id='{B}' WHERE salary_name='__rls_check_A__'","zero"],

   ["B","count","B reads A's allocations","SELECT count(*) FROM public.salary_allocations WHERE category='__rls_check__'","zero"],
   ["B","dml","B updates A's allocations","UPDATE public.salary_allocations SET percentage=50 WHERE id='{AID}'","zero"],
   ["B","dml","B deletes A's allocations","DELETE FROM public.salary_allocations WHERE id='{AID}'","zero"],
   ["B","dml","B inserts allocation into A's salary","INSERT INTO public.salary_allocations(salary_id,category,percentage,allocated_amount) VALUES ('{SA}','__rls_check_B__',10,1)","zero"],
   ["A","dml","A moves allocation to B's salary","UPDATE public.salary_allocations SET salary_id='{SB}' WHERE id='{AID}'","zero"],
   ["A","dml","A inserts allocation into B's salary","INSERT INTO public.salary_allocations(salary_id,category,percentage,allocated_amount) VALUES ('{SB}','__rls_check_A__',10,1)","zero"],

   ["B","count","B reads A's custom categories","SELECT count(*) FROM public.custom_categories WHERE name='__rls_check__'","zero"],
   ["B","dml","B deletes A's custom categories","DELETE FROM public.custom_categories WHERE name='__rls_check__'","zero"],
   ["B","dml","B updates A's custom categories","UPDATE public.custom_categories SET name='hacked' WHERE name='__rls_check__'","zero"],
   ["B","dml","B inserts custom category as A","INSERT INTO public.custom_categories(user_id,name,type) VALUES ('{A}','__rls_check2__','expense')","zero"],

   ["B","count","B reads A's usage","SELECT count(*) FROM public.usage_tracking WHERE period_start=DATE '1999-01-01'","zero"],
   ["B","dml","B updates A's usage","UPDATE public.usage_tracking SET count=999 WHERE period_start=DATE '1999-01-01'","zero"],
   ["B","dml","B deletes A's usage","DELETE FROM public.usage_tracking WHERE period_start=DATE '1999-01-01'","zero"],
   ["B","dml","B inserts usage as A","INSERT INTO public.usage_tracking(user_id,metric,count,period_start,period_end) VALUES ('{A}','goals',0,DATE '1999-02-01',DATE '1999-02-28')","zero"],
   ["B","dml","B inserts own usage (users must not write usage)","INSERT INTO public.usage_tracking(user_id,metric,count,period_start,period_end) VALUES ('{B}','goals',0,DATE '1999-03-01',DATE '1999-03-31')","zero"],

   ["B","count","B reads A's activity logs","SELECT count(*) FROM public.user_activity_logs WHERE action='__rls_check__'","zero"],
   ["B","dml","B inserts activity log as A","INSERT INTO public.user_activity_logs(user_id,action) VALUES ('{A}','__rls_check__')","zero"],
   ["B","dml","B inserts own activity log (users must not write logs)","INSERT INTO public.user_activity_logs(user_id,action) VALUES ('{B}','__rls_check__')","zero"],
   ["B","dml","B deletes A's activity logs","DELETE FROM public.user_activity_logs WHERE action='__rls_check__'","zero"],

   ["B","count","B reads A's error logs","SELECT count(*) FROM public.error_logs WHERE error_message='__rls_check__'","zero"],
   ["A","count","A reads own error logs (service-only table)","SELECT count(*) FROM public.error_logs WHERE error_message='__rls_check__'","zero"],
   ["B","dml","B inserts error log as A","INSERT INTO public.error_logs(user_id,error_message) VALUES ('{A}','__rls_check__')","zero"],
   ["A","dml","A inserts own error log","INSERT INTO public.error_logs(user_id,error_message) VALUES ('{A}','__rls_check__')","zero"],

   ["B","count","B reads A's subscription","SELECT count(*) FROM public.subscriptions WHERE stripe_subscription_id='__rls_check__'","zero"],
   ["B","dml","B updates A's subscription","UPDATE public.subscriptions SET tier='Business' WHERE stripe_subscription_id='__rls_check__'","zero"],
   ["A","dml","A upgrades own subscription","UPDATE public.subscriptions SET tier='Business' WHERE user_id='{A}'","zero"],
   ["A","dml","A inserts own subscription","INSERT INTO public.subscriptions(user_id,tier) VALUES ('{A}','Business')","zero"],
   ["A","dml","A deletes own subscription","DELETE FROM public.subscriptions WHERE user_id='{A}'","zero"],

   ["B","count","B reads A's profile","SELECT count(*) FROM public.users WHERE id='{A}'","zero"],
   ["B","dml","B updates A's profile","UPDATE public.users SET name='hacked' WHERE id='{A}'","zero"],
   ["B","dml","B deletes A's profile","DELETE FROM public.users WHERE id='{A}'","zero"],
   ["B","dml","B inserts profile as A","INSERT INTO public.users(id,email,name) VALUES ('{A}','x@example.com','x')","zero"],
   ["A","dml","A sets own tier to Business","UPDATE public.users SET subscription_tier='Business' WHERE id='{A}'","zero"],
   ["A","dml","A sets own stripe_customer_id","UPDATE public.users SET stripe_customer_id='cus_x' WHERE id='{A}'","zero"],
   ["A","dml","A sets own email_verified","UPDATE public.users SET email_verified=true WHERE id='{A}'","zero"],
   ["A","dml","A changes own id to B's","UPDATE public.users SET id='{B}' WHERE id='{A}'","zero"],
   ["A","dml","A deletes own profile row (client-side delete)","DELETE FROM public.users WHERE id='{A}'","zero"],

   ["A","dml","A writes system_config","UPDATE public.system_config SET value='1'","zero"],
   ["A","dml","A inserts system_config","INSERT INTO public.system_config(key,value) VALUES ('__rls_check__','1')","zero"],
   ["A","dml","A deletes system_config","DELETE FROM public.system_config","zero"],

   ["anon","count","anon reads transactions","SELECT count(*) FROM public.transactions","zero"],
   ["anon","count","anon reads users","SELECT count(*) FROM public.users","zero"],
   ["anon","count","anon reads goals","SELECT count(*) FROM public.goals","zero"],
   ["anon","count","anon reads system_config","SELECT count(*) FROM public.system_config","zero"],
   ["anon","dml","anon inserts transaction","INSERT INTO public.transactions(user_id,category,amount,type,date) VALUES ('{A}','Other',1,'Spending',current_date)","zero"],

   ["A","count","[control] A reads own transactions","SELECT count(*) FROM public.transactions WHERE note='__rls_check__'","positive"],
   ["A","dml","[control] A updates own transaction","UPDATE public.transactions SET amount=2 WHERE note='__rls_check__'","positive"],
   ["A","dml","[control] A inserts own transaction","INSERT INTO public.transactions(user_id,category,amount,type,date,note) VALUES ('{A}','Other',3,'Saving',current_date,'__rls_check__')","positive"],
   ["A","count","[control] A reads own goals","SELECT count(*) FROM public.goals WHERE title='__rls_check__'","positive"],
   ["A","dml","[control] A updates own goal","UPDATE public.goals SET current_amount=1 WHERE title='__rls_check__'","positive"],
   ["A","count","[control] A reads own salaries","SELECT count(*) FROM public.salaries WHERE salary_name='__rls_check_A__'","positive"],
   ["B","count","[control] B reads own salary","SELECT count(*) FROM public.salaries WHERE salary_name='__rls_check_B__'","positive"],
   ["A","count","[control] A reads own allocations","SELECT count(*) FROM public.salary_allocations WHERE id='{AID}'","positive"],
   ["A","dml","[control] A updates own allocation","UPDATE public.salary_allocations SET percentage=20 WHERE id='{AID}'","positive"],
   ["A","dml","[control] A inserts allocation into own salary","INSERT INTO public.salary_allocations(salary_id,category,percentage,allocated_amount) VALUES ('{SA}','__rls_check2__',10,1)","positive"],
   ["A","count","[control] A reads own custom categories","SELECT count(*) FROM public.custom_categories WHERE name='__rls_check__'","positive"],
   ["A","dml","[control] A inserts own custom category","INSERT INTO public.custom_categories(user_id,name,type) VALUES ('{A}','__rls_check2__','saving')","positive"],
   ["A","dml","[control] A deletes own custom category","DELETE FROM public.custom_categories WHERE name='__rls_check2__'","positive"],
   ["A","count","[control] A reads own usage","SELECT count(*) FROM public.usage_tracking WHERE period_start=DATE '1999-01-01'","positive"],
   ["A","count","[control] A reads own activity logs","SELECT count(*) FROM public.user_activity_logs WHERE action='__rls_check__'","positive"],
   ["A","count","[control] A reads own subscription","SELECT count(*) FROM public.subscriptions WHERE stripe_subscription_id='__rls_check__'","positive"],
   ["A","count","[control] A reads own profile","SELECT count(*) FROM public.users WHERE id='{A}'","positive"],
   ["A","dml","[control] A edits own profile (timezone)","UPDATE public.users SET timezone=timezone WHERE id='{A}'","positive"],
   ["A","count","[control] A reads system_config","SELECT count(*) FROM public.system_config","positive"]
  ]$j$::jsonb;

  FOR i IN 0 .. jsonb_array_length(cases) - 1 LOOP
    c := cases -> i;
    q := c ->> 3;
    q := replace(replace(replace(replace(replace(q,
           '{AID}', v_alloc_a::text), '{SA}', v_sal_a::text), '{SB}', v_sal_b::text),
           '{A}', v_a::text), '{B}', v_b::text);
    IF c ->> 1 = 'dml' THEN
      q := 'WITH x AS (' || q || ' RETURNING 1) SELECT count(*) FROM x';
    END IF;

    rolename := CASE c ->> 0 WHEN 'anon' THEN 'anon' ELSE 'authenticated' END;
    uid := CASE c ->> 0 WHEN 'A' THEN v_a WHEN 'B' THEN v_b ELSE NULL END;

    PERFORM set_config('request.jwt.claims',
      CASE WHEN uid IS NULL THEN '{"role":"anon"}'
           ELSE json_build_object('sub', uid, 'role', 'authenticated', 'email', 'rls-check@example.com')::text END,
      true);
    PERFORM set_config('request.jwt.claim.sub', COALESCE(uid::text, ''), true);
    PERFORM set_config('request.jwt.claim.role', rolename, true);
    EXECUTE 'SET LOCAL ROLE ' || quote_ident(rolename);

    n := NULL;
    blocked := false;
    BEGIN
      EXECUTE q INTO n;
    EXCEPTION WHEN OTHERS THEN
      blocked := true;
      outcome := 'error ' || SQLSTATE;
    END;
    RESET ROLE;

    IF NOT blocked THEN
      outcome := n || ' row(s)';
    END IF;

    IF c ->> 4 = 'zero' THEN
      ok := blocked OR n = 0;
    ELSE
      ok := (NOT blocked) AND n >= 1;
    END IF;

    rows_out := rows_out || jsonb_build_array(jsonb_build_array(
      i + 1, CASE WHEN ok THEN 'PASS' ELSE 'FAIL' END,
      c ->> 0, c ->> 2,
      CASE WHEN c ->> 4 = 'zero' THEN 'blocked / 0 rows' ELSE '>= 1 row' END,
      outcome));
  END LOOP;

  -- ---------- cleanup (as admin) ----------
  DELETE FROM public.transactions       WHERE note = '__rls_check__';
  DELETE FROM public.goals              WHERE title = '__rls_check__';
  DELETE FROM public.salaries           WHERE salary_name IN ('__rls_check_A__', '__rls_check_B__');
  DELETE FROM public.custom_categories  WHERE name IN ('__rls_check__', '__rls_check2__');
  DELETE FROM public.usage_tracking     WHERE period_start = DATE '1999-01-01';
  DELETE FROM public.user_activity_logs WHERE action = '__rls_check__';
  DELETE FROM public.error_logs         WHERE error_message = '__rls_check__';
  DELETE FROM public.subscriptions      WHERE stripe_subscription_id = '__rls_check__';

  INSERT INTO pg_temp.rls_results
  SELECT (r ->> 0)::int, r ->> 1, r ->> 2, r ->> 3, r ->> 4, r ->> 5
  FROM jsonb_array_elements(rows_out) AS r;
END
$do$;

-- Result: failures first. Expect zero FAIL rows.
SELECT result, who, test, expected, outcome
FROM pg_temp.rls_results
ORDER BY (result = 'PASS'), n;
