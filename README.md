# Steward Financing

For Google Sheets two-way synchronization setup, see [GOOGLE_SHEETS_SETUP.md](GOOGLE_SHEETS_SETUP.md).

A personal finance web app for tracking **receipts, allowances, and money on hand**.

Built with **React + Vite + Tailwind CSS**, backed by **Supabase** (Postgres, Auth,
Storage), and deployed on **Vercel**.

## Features

- **📷 Receipt scanning** — photograph or upload a receipt; OCR (Tesseract.js, runs
  in the browser) reads the date, vendor, line items, and total. You review and fix
  anything it misread, then save. The image is stored in Supabase Storage and the
  receipt automatically becomes an expense on your dashboard, categorized by what
  it was for.
- **👥 Money handed to people** — record how much you gave someone, log what they
  spend out of it, and always see: total given, total they spent, and the balance
  still on their hands.
- **🔐 Private person access** — assign an account email to a person so they can
  create their own login and see only their handouts, expenses, and remaining balance.
- **⚙️ Fine-grained user settings** — owners can independently allow balance,
  handout, expense-history, and expense-entry access for each linked person.
- **🏷️ Custom presets** — owners can maintain fixed categories and reusable
  subcategory suggestions for every expense form.
- **💵 Money on hand** — always visible in the sidebar, derived from
  `cash in − your expenses − handouts ± adjustments`.
- **🧮 Tally** — the dashboard reconciles everything: money on hand + your expenses
  + others' expenses + others' balances always equals your total cash in.
- **📁 Excel import/export** — download all data as an `.xlsx` workbook
  (Transactions, People, Handouts, PersonExpenses, Receipts sheets), edit or
  analyze it in Excel, and re-import safely (rows keep their IDs, so re-importing
  a backup updates instead of duplicating).
- **🧩 Guided Excel mapping** — download a blank database-ready template, or map
  columns from a differently formatted workbook and preview rows before importing.
- **🔮 Planned** — invoices and receiving e-money (GCash/Maya/bank transfer); the
  schema and cash-in flow are already shaped to absorb these.

## Setup

### 1. Supabase

1. Create a project at [supabase.com](https://supabase.com).
2. Open **SQL Editor**, paste the contents of [`supabase/schema.sql`](supabase/schema.sql),
   and run it. This creates the tables, row-level security policies (each user can
   only see their own data), and the private `receipts` storage bucket.
   Re-run the same file after upgrades; migrations use `if not exists` and safely
   refresh the access policies and helper function.
3. In **Authentication → Providers**, make sure **Email** is enabled. (Disable
   "Confirm email" if you want instant sign-ups while testing.)
4. In **Authentication → URL Configuration**, set the production Site URL and add
   `https://stewardfin.vercel.app/**` to Redirect URLs so password-reset emails
   return users to the new-password screen.
5. Copy the **Project URL** and **anon public key** from
   **Project Settings → API**.

### 2. Local development

```bash
cp .env.example .env    # then paste your Supabase URL + anon key
npm install
npm run dev
```

Open http://localhost:5173, create an account, and start with a **Cash in** on the
"Cash In / Out" page — that seeds your money on hand.

### 3. Deploy to Vercel

1. Push this repo to GitHub and import it in [Vercel](https://vercel.com/new).
2. Framework preset: **Vite** (build command `npm run build`, output `dist` —
   auto-detected).
3. Add the environment variables from your `.env`
   (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, optionally
   `VITE_CURRENCY_SYMBOL`).
4. Deploy. `vercel.json` already rewrites all routes to `index.html` for SPA
   routing.

## How the money math works

| Concept | Definition |
|---|---|
| Money on hand | `cash_in + adjustments − personal expenses − handouts` |
| Person balance | `handouts to them − their recorded expenses` |
| Total expenses | your expenses + all person expenses |
| Tally | money on hand + total expenses + person balances **= cash in + adjustments** (always) |

Saving a receipt creates a linked `expense` transaction, so receipts flow into the
same math (deleting the receipt removes the expense too — enforced by a database
cascade, not client code).

## Architecture notes

- `src/lib/` — pure logic (Supabase client, OCR parsing, Excel I/O, formatting);
  no React in here, so it's unit-testable and reusable.
- `src/context/` — `AuthContext` (session) and `DataContext` (all rows + derived
  totals computed in one place, so every page agrees on the numbers).
- `src/pages/` + `src/components/` — UI only; all writes go through Supabase with
  RLS enforcing per-user isolation server-side.
- Security: the anon key is safe to expose (RLS is the boundary); receipt images
  live in a **private** bucket accessed via short-lived signed URLs; storage
  policies restrict each user to their own `user_id/` folder.
- Heavy dependencies (Tesseract, ExcelJS, Supabase) are split into separate
  bundles so the initial page load stays small.
