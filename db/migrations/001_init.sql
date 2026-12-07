-- CHS Driver app: initial schema.
-- Applied by `node --env-file=.env.local scripts/migrate.mjs`.
-- All access goes through the Next.js server; the browser never talks to the database.

-- Logins: one admin plus one per driver (Ship Via "D <name>" from AutoCount).
create table app_users (
  username    text primary key,
  role        text not null check (role in ('driver', 'admin')),
  ship_via    text unique,
  code        text,
  phone       text,
  pw_hash     text not null,
  must_change boolean not null default true,
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

-- Login sessions. Only a SHA-256 hash of the cookie token is stored.
create table sessions (
  token_hash text primary key,
  username   text not null references app_users(username) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index sessions_username on sessions(username);

-- What the driver did at each delivery (returns, credit notes, payments, signature).
create table stops (
  invoice_no text primary key,
  driver     text not null,
  inv_date   date not null,
  data       jsonb not null,
  updated_at timestamptz not null default now()
);
create index stops_inv_date on stops(inv_date);

-- Activity log; every action carries GPS when the phone allows it.
create table events (
  id          text primary key,
  username    text not null,
  ts          timestamptz not null,
  type        text not null,
  data        jsonb not null default '{}'::jsonb,
  received_at timestamptz not null default now()
);
create index events_ts on events(ts);

-- End-of-day cash count, one per driver per day. Locked once submitted.
create table eod_reports (
  driver     text not null,
  date       date not null,
  data       jsonb not null,
  locked     boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (driver, date)
);

-- Photos (returns, payment screenshots, receipts, signatures) as compressed JPEG data URLs.
create table photos (
  id         text primary key,
  username   text not null,
  data       text not null,
  created_at timestamptz not null default now()
);

-- App-wide settings (e.g. the fixed daily cash float).
create table settings (
  id   int primary key default 1 check (id = 1),
  data jsonb not null default '{"float":0}'::jsonb
);
insert into settings(id) values (1);

-- Warehouse ticks on the consolidated returns list.
create table return_checks (
  date    date not null,
  key     text not null,
  checked boolean not null,
  by_user text,
  at      timestamptz not null default now(),
  primary key (date, key)
);
