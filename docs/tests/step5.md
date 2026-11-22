# Step 5 manual test: account deletion

Prereq: `SUPABASE_SERVICE_ROLE_KEY` set in `.env.local`.

1. Register a throwaway account and add a transaction.
2. Settings > Danger Zone > Delete Account. A dialog asks for your password.
3. Enter a wrong password: inline error "Incorrect password"; account still exists.
4. Enter the correct password: toast, redirect to /login.
5. Try to log in with the same credentials: must fail.
6. Supabase dashboard > Authentication > Users: the row is gone.
7. SQL editor: `select count(*) from public.users where email = '<email>';` and the same for `transactions` of that user id: both 0 (cascade).
8. Without the env var set: deletion returns a generic error, server log shows "SUPABASE_SERVICE_ROLE_KEY is not set".
