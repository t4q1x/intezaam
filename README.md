# INTEZAAM · انتظام

**Every Event, Perfectly Arranged.** An event planning and vendor marketplace for Pakistan. Customers build an event from a priced catalog. The INTEZAAM team sends the request to contracted vendors, compares their quotations and confirms the booking. The platform records a 10% commission and pays vendors their 90% share. All amounts are in PKR (₨).

## Stack

- React 19, Vite, TypeScript, Tailwind CSS v4, Radix primitives, Lucide, Framer Motion, Recharts, TanStack Query
- Supabase: Postgres with row-level security, Auth, Storage, Realtime and Edge Functions
- Vercel for hosting (static SPA)

## Roles

| Role | How it is created | What it can do |
|---|---|---|
| Customer | Signs up at `/register` | Build events, submit requests, approve quotations, record payments, message, review |
| Vendor | Signs up at `/register` as a vendor, then waits for admin approval. A vendor row an admin created links automatically when the vendor signs up with the same email | Accept or decline requests, send quotations, see earnings and payouts, manage portfolio |
| Admin | Never via signup. Run `select public.grant_admin('person@example.com');` in the Supabase SQL editor after that person has signed up | Everything: requests, vendor assignment, quote selection, catalog and pricing, payment verification, payouts, analytics |

## Order workflow

1. The customer submits a request. Prices are snapshotted from the catalog on the server; the client never sends prices.
2. The admin reviews it, prices any custom items and assigns vendors.
3. Vendors accept and quote. Quote totals are computed in the database.
4. The admin compares quotes and selects one. The customer approves or declines it.
5. On approval the booking is confirmed. A commission row (10%) and a vendor payout (90%) are created.
6. The customer or admin records payments (bank transfer, JazzCash, Easypaisa, cash and so on). **Payments are manual: nothing is charged online.** A payment counts only after an admin verifies it.
7. When the customer has paid in full, the vendor payout becomes "ready" and the admin records it as paid.

Every privileged step is a `SECURITY DEFINER` SQL function in `supabase/migrations/0003_workflow.sql`, and triggers block direct writes to statuses and amounts.

## Local setup

```bash
npm install
cp .env.example .env.local   # fill in your Supabase URL and publishable key
npm run dev
```

Apply the SQL files in `supabase/migrations/` in order to a new Supabase project (SQL editor or `supabase db push`). Deploy the edge function with `supabase functions deploy ai-planner`.

### Environment variables

| Name | Where | Notes |
|---|---|---|
| `VITE_SUPABASE_URL` | `.env.local` / Vercel | Public |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | `.env.local` / Vercel | Public (anon / publishable key) |
| `ANTHROPIC_API_KEY` | Supabase → Edge Functions → Secrets | Optional. Without it the AI planner uses its built-in rule-based engine. Never put it in the frontend |

### Supabase Auth settings

In Authentication → URL Configuration, set **Site URL** to your production URL and add `https://YOUR-DOMAIN/**` and `http://localhost:5173/**` to the redirect URLs, so verification and password-reset links work. The built-in email sender is rate-limited (a few emails per hour); add custom SMTP (Resend, Postmark, SES and so on) before launch.

## Demo data

The catalog (9 event types, 61 services with PKR prices) and four vendors marked **(Demo)** are seed data in `0004_storage_seed.sql`. Admins can edit or hide everything from the Catalog and Vendors screens.

For dashboard demos, `supabase/seed/demo_analytics.sql` adds about 12 months of backdated orders (codes `DEMO-0001`…, `is_demo = true`, demo customers who cannot sign in, payments with `DEMO-` references). Run it in the Supabase SQL editor; it is safe to re-run. `supabase/seed/demo_cleanup.sql` removes all of it.

## Tests

`npm run test:e2e` runs the whole workflow against the configured Supabase project with test accounts listed in `test-accounts.local` (gitignored). It also checks that customers and vendors cannot change statuses, prices or roles, or see data that is not theirs.

## Deploy to Vercel

Import the GitHub repository in Vercel, keep the Vite preset, add the two `VITE_` variables, and deploy. `vercel.json` rewrites all routes to `index.html`.
