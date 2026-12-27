# BudgetBuddy

A personal budgeting app: record spending and saving in US dollars or Lebanese pounds, split salaries into categories, follow savings goals, and export yearly reports.

It is a portfolio project. The Free, Pro and Business plans are a demonstration of plan limits only: no payments are taken, and the plan cannot be changed from the app.

![Dashboard](docs/screenshots/dashboard.png)

## Features

**Dashboard**
- This month's spending, saving and net amount, converted to one currency.
- Spending by category (donut chart) and weekly spending against saving (bar chart). Every chart has a "Show data" table for screen readers and keyboard users.
- Recent transactions, goal progress, a budget overview based on your latest salary, and plan usage.
- A short getting-started checklist for new accounts.

**Transactions**
- Add, edit and delete spending or saving entries in USD or LBP, with a category, date and optional note.
- Built-in categories, plus your own categories on the Pro and Business plans.
- Grouped by day, with search and a type filter over the loaded entries and a button to load older ones.

![Transactions](docs/screenshots/transactions.png)

**Goals**
- A target amount in USD or LBP, the amount saved so far and an optional deadline.
- Status is worked out for you: Active, Completed, Overdue (past the deadline), or Failed when you mark it so.
- Filter by status.

![Goals](docs/screenshots/goals.png)

**Salaries**
- Several income sources, each split into categories by percentage. The total cannot go above 100%.
- An allocation chart and a detail page per salary.

**Reports**
- Any year with data: total saved and spent, month-by-month breakdown, spending changes by category against the previous month, and goals due that year.
- Downloads: monthly report (CSV), category analysis (CSV) and annual summary (PDF).

**Account and data**
- Sign up and sign in with email and password, change password, sign out, delete the account and all its data.
- Export all your data as CSV from Settings.
- A privacy page explaining what is stored.

**Currencies.** Amounts are stored in the currency you entered. Totals convert LBP to USD with a single exchange rate kept in the database (`system_config`), not a live rate.

## Security

- Row Level Security on every table: an account can read and change only its own rows.
- Server Actions check the signed-in user, validate input with Zod and return plain error messages.
- Sign-in and sign-up are rate limited per IP address.
- Enforced Content Security Policy, HSTS, `X-Frame-Options: DENY` and related headers (see `next.config.ts`).
- The Supabase service role key is used only on the server, to delete an account.

Plan limits (for example 200 transactions a month on Free), the 100% cap on salary allocations, goal status and field lengths are checked twice: in the Server Actions, and by database triggers (`supabase/migrations/005_db_rules.sql`), so calling the Supabase API directly cannot get around them.

## Tech stack

- [Next.js 15](https://nextjs.org/) (App Router, Server Actions) and React 19, in TypeScript
- [Supabase](https://supabase.com/) for Postgres and authentication (`@supabase/ssr`)
- [Tailwind CSS v4](https://tailwindcss.com/), [Radix UI](https://www.radix-ui.com/) and [shadcn/ui](https://ui.shadcn.com/) components, [Framer Motion](https://motion.dev/)
- [React Hook Form](https://react-hook-form.com/) and [Zod](https://zod.dev/)
- [Recharts](https://recharts.org/) for charts, [jsPDF](https://github.com/parallax/jsPDF) and jsPDF-AutoTable for the PDF
- [Vitest](https://vitest.dev/) for unit tests, [Playwright](https://playwright.dev/) for end-to-end tests

## Run it locally

You need Node.js 20 or later and a Supabase project.

1. Install:
   ```bash
   git clone https://github.com/maryamkanj/budgetbuddy.git
   cd budgetbuddy
   npm install
   ```
2. Copy `.env.example` to `.env.local` and fill in the three Supabase values. The comments in the file say where to find each one.
3. Set up the database: in the Supabase SQL editor, run `supabase/sql/schema.sql` and then each file in `supabase/migrations/` in name order. [docs/DEPLOY.md](docs/DEPLOY.md) lists them and the Auth settings.
4. Start the app:
   ```bash
   npm run dev
   ```
   and open http://localhost:3000.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Development server |
| `npm run build` / `npm start` | Production build and server |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript, no output files |
| `npm test` | Unit tests (Vitest) |
| `npm run test:e2e` | End-to-end tests (Playwright) |

The end-to-end tests run against a real Supabase project. They create users whose email starts with `bb-e2e-` using the service role key, and delete them afterwards. Point them at a test project, not at one with real users. They use http://localhost:3000: if nothing is running there, Playwright starts `npm run dev` for you. Testing a production build (`npm run build && npm start`) is closer to what users get. Sign-ins are limited to 20 per IP address every 15 minutes, so restart the server between full runs.

## Deploying

The live site is at [budgetbuddy-zeta.vercel.app](https://budgetbuddy-zeta.vercel.app). See [docs/DEPLOY.md](docs/DEPLOY.md) for deploying your own on Vercel.

## License

[MIT](LICENSE)
