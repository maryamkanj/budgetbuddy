# Step 7 - Security headers and CSP: manual verification

## 1. Headers with curl (after deploy, or `npm run build && npm start` locally)

    curl -I https://YOUR-DOMAIN/login

Expect these in the response:

- `content-security-policy-report-only: default-src 'self'; ...`
- `x-frame-options: DENY`
- `x-content-type-options: nosniff`
- `referrer-policy: strict-origin-when-cross-origin`
- `permissions-policy: camera=(self), microphone=(), geolocation=(), payment=()`
- `strict-transport-security: max-age=63072000; includeSubDomains` (HTTPS only; browsers ignore it on http://localhost)

## 2. securityheaders.com

Scan the deployed URL. Expect a good grade. A Report-Only CSP is shown as
"present but not enforced", so it will not get full credit until enforced.

## 3. Reading CSP violations before enforcing

1. Open the deployed app, DevTools > Console, keep it open.
2. Visit every page: login, register, dashboard, transactions, goals, salaries,
   reports, settings, subscription. Export a PDF, add/edit/delete things.
3. Violations appear as: `[Report Only] Refused to ... because it violates the
   following Content Security Policy directive: "..."`.
4. For each one, decide: legitimate (add the origin to the policy in
   `next.config.ts`) or unexpected (investigate).
5. When a full click-through produces no violations, rename the header key in
   `next.config.ts` from `Content-Security-Policy-Report-Only` to
   `Content-Security-Policy`, redeploy and re-test.

## 4. Metadata

View page source: `<title>` should be `BudgetBuddy`, with `meta description`
and `og:*` tags. No 404s for icon/manifest files in the Network tab.

## Known tradeoffs

- `script-src 'unsafe-inline'` is used because Next.js inlines bootstrap
  scripts. Nonce-based CSP needs middleware nonces + dynamic rendering;
  do that before relying on CSP as an XSS defence.
- `style-src 'unsafe-inline'` is needed for Tailwind / framer-motion.
- `/apple-touch-icon.png`, favicons and `site.webmanifest` never existed in
  `public/`; icons now point at `/logo.png`. Add a proper favicon set later.
