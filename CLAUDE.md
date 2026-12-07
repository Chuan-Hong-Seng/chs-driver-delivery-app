@AGENTS.md

# CHS Driver Delivery App

Delivery app for Chuan Hong Seng (CHS) drivers. Early stage: the project is set up and connected to its database, but no features or tables exist yet.

## Stack

- Next.js 16 (App Router, `src/` folder, `@/*` import alias), React 19, TypeScript
- Tailwind CSS v4 (theme tokens live in `src/app/globals.css` under `@theme`)
- Neon Postgres through `pg`; use `getPool()` from `src/lib/db.ts` (server-only)

## Commands

- `npm run dev`: dev server on http://localhost:3000
- `npm run build`: production build (run before committing)
- `npm run lint`: ESLint
- `npx tsc --noEmit`: typecheck

## Environment

- Secrets live in `.env.local` (git-ignored). `.env.example` lists the keys.
- `DATABASE_URL` is the pooled connection for the app; `DATABASE_URL_UNPOOLED` is the direct one for migrations and scripts.
- Node scripts do not load `.env.local` on their own: run them with `node --env-file=.env.local script.mjs`.

## Rules

- Never commit `.env.local` or print secret values.
- Mobile first: drivers use this app on their phones.
- Keep database access on the server (Server Components, Server Actions, route handlers).
- Read the Next.js docs in `node_modules/next/dist/docs/` before using an API you are unsure of: this version differs from older ones.
