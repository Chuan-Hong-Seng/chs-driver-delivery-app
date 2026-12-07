@AGENTS.md

# CHS Driver Delivery App

Delivery app for Chuan Hong Seng (CHS) drivers: each driver logs in, sees today's and tomorrow's invoices (Ship Via "D <name>"), and records returns, credit notes, payments and the end-of-day cash count. Admin manages logins and reviews reports. Chinese first, English second.

## Status

- **Stage 1 (done):** logins (one per driver + admin), forced password change, admin password reset, driver delivery list (today / tomorrow) and invoice detail with credit notes. Installable (web app manifest).
- **Stage 2 (done):** returns with photos, credit-note ticking, payments (cash / PayNow QR / transfer / cheque / owe + signature), offline outbox + sync (`src/lib/outbox.ts` → `/api/driver/sync`), GPS activity log, end-of-day cash count (`/eod`, locks the day and saves a report snapshot), admin dashboard per date, day report per driver, admin amendments (logged in `amendments`, old + new value, note required), warehouse returns list, activity log, and the daily report PDF (`/api/report/<driver>/<date>/pdf`, `src/lib/report-pdf.tsx`, Noto Sans SC fonts in `src/fonts/`).
- **Next stages:** WhatsApp / email documents (delivery notice, receipt).
- `prototype/` is the earlier static version (vanilla JS + Supabase). It is the **feature spec** for the next stages: port behaviour from `prototype/js/app.js` and `prototype/js/store.js`; `prototype/supabase/setup.sql` shows the data each feature stores. Do not deploy it.
- Invoices come **live from Inistate** (`src/lib/inistate.ts`) when `INISTATE_API_KEY` is set, otherwise from sample data (`src/lib/sample-data.ts`). Inistate list calls need a listingId (`iv-open`, `nb-unapplied`), full entries come from the "view" form one request at a time (~5 s each, parallel calls fail), so full entries are cached in Neon `inistate_entries` by `audit.updatedDate`. `npm run inistate:check` tests the connection. `/api/cron/preload` (Vercel Cron in `vercel.json`, every 2 h 05:00-21:00 SGT, once-a-day entries so the Hobby plan accepts them) downloads drivers' invoices ahead of time, 4 min per run, guarded by `CRON_SECRET` and the `job_locks` table. Nothing is ever written back to Inistate / AutoCount.

## Stack

- Next.js 16 (App Router, `src/` folder, `@/*` import alias), React 19, TypeScript
- `cacheComponents` is on: anything reading cookies or the database must sit behind `<Suspense>`
- Tailwind CSS v4 (theme tokens and shared classes like `.card`, `.btn` live in `src/app/globals.css`)
- Neon Postgres through `pg`; use `getPool()` from `src/lib/db.ts` (server-only)

## Layout

- `src/lib/auth.ts`: sessions (httpOnly cookie, SHA-256 of the token in `sessions`), `getCurrentUser`, `requireUser`
- `src/lib/password.ts` + `scripts/lib/password.mjs`: scrypt hashing (keep the two identical)
- `src/lib/stop.ts`: what a driver records per delivery and at closing, and the money logic (`calc`, `summarizeDay`, `cashCheck`), shared by phone and server
- `src/lib/work.ts`: saved stops / closings, day reports and sync (server); `src/lib/admin-data.ts` + `src/app/admin/actions.ts`: admin queries and amendments (each in one transaction)
- `src/app/actions.ts`: Server Actions (login, logout, change / reset password)
- `src/app/api/driver/invoices/route.ts`: the driver's invoices; the phone keeps the last copy (`src/lib/driver-cache.ts`) so screens open without signal
- `src/lib/i18n.ts` + `src/components/lang.tsx`: `[中文, English]` texts, `useLang()`
- `src/lib/dates.ts`: days are Singapore time (`sgDay`)
- `db/migrations/*.sql`: schema, applied in order by `scripts/migrate.mjs`

## Commands

- `npm run dev`: dev server on http://localhost:3000
- `npm run build`: production build (run before committing)
- `npm run lint`: ESLint
- `npx tsc --noEmit`: typecheck
- `npm run db:migrate`: apply new files in `db/migrations/`
- `npm run db:seed`: create missing logins; temporary passwords go to `temp-passwords-*.txt` (git-ignored, never print or commit)

## Environment

- Secrets live in `.env.local` (git-ignored). `.env.example` lists the keys.
- `DATABASE_URL` is the pooled connection for the app; `DATABASE_URL_UNPOOLED` is the direct one for migrations and scripts.
- Node scripts do not load `.env.local` on their own: run them with `node --env-file=.env.local script.mjs`.
- On this Windows machine Node is at `C:\Program Files\nodejs` and may be missing from the shell PATH.

## Rules

- Never commit `.env.local` or `temp-passwords-*.txt`, or print secret values or passwords.
- Mobile first: drivers use this app on their phones.
- Keep database access on the server (Server Components, Server Actions, route handlers).
- Every user-facing text goes through `i18n.ts` in both Chinese and English.
- Read the Next.js docs in `node_modules/next/dist/docs/` before using an API you are unsure of: this version differs from older ones.
