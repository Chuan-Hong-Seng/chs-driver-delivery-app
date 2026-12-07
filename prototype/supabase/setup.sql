-- =====================================================================
-- CHS Driver app — database setup for Supabase
-- Paste this whole file into Supabase > SQL Editor > New query > Run.
-- Safe to run again: it keeps existing data and existing passwords.
-- The LAST result shows each NEW user's temporary password (shown once).
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------- tables ----------
create table if not exists app_users (
  username    text primary key,
  role        text not null check (role in ('driver','admin')),
  ship_via    text unique,
  code        text,
  phone       text,
  pw_hash     text not null,
  must_change boolean not null default true,
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);
create table if not exists sessions (
  token      uuid primary key default gen_random_uuid(),
  username   text not null references app_users(username) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '30 days'
);
create table if not exists stops (
  invoice_no text primary key,
  driver     text not null,
  inv_date   date not null,
  data       jsonb not null,
  updated_at timestamptz not null default now()
);
create index if not exists stops_inv_date on stops(inv_date);
create table if not exists events (
  id          text primary key,
  username    text not null,
  ts          timestamptz not null,
  type        text not null,
  data        jsonb not null default '{}'::jsonb,
  received_at timestamptz not null default now()
);
create index if not exists events_ts on events(ts);
create table if not exists eod_reports (
  driver     text not null,
  date       date not null,
  data       jsonb not null,
  locked     boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (driver, date)
);
create table if not exists photos (
  id         text primary key,
  username   text not null,
  data       text not null,
  created_at timestamptz not null default now()
);
create table if not exists settings (
  id   int primary key default 1 check (id = 1),
  data jsonb not null default '{"float":0}'::jsonb
);
insert into settings(id) values (1) on conflict do nothing;
create table if not exists return_checks (
  date    date not null,
  key     text not null,
  checked boolean not null,
  by_user text,
  at      timestamptz not null default now(),
  primary key (date, key)
);

-- Lock all tables: the app can only go through the functions below.
alter table app_users     enable row level security;
alter table sessions      enable row level security;
alter table stops         enable row level security;
alter table events        enable row level security;
alter table eod_reports   enable row level security;
alter table photos        enable row level security;
alter table settings      enable row level security;
alter table return_checks enable row level security;
revoke all on app_users, sessions, stops, events, eod_reports, photos, settings, return_checks from anon, authenticated;

-- ---------- helpers (not callable from the app) ----------
create or replace function _user(p_token uuid) returns app_users
language plpgsql security definer set search_path = public, extensions as $$
declare u app_users;
begin
  select a.* into u from sessions s join app_users a on a.username = s.username
   where s.token = p_token and s.expires_at > now() and a.active;
  if not found then raise exception 'invalid_session'; end if;
  return u;
end $$;

create or replace function _admin(p_token uuid) returns app_users
language plpgsql security definer set search_path = public, extensions as $$
declare u app_users;
begin
  u := _user(p_token);
  if u.role <> 'admin' then raise exception 'not_admin'; end if;
  return u;
end $$;

-- ---------- public functions ----------
create or replace function list_drivers() returns jsonb
language sql security definer set search_path = public, extensions as $$
  select coalesce(jsonb_agg(jsonb_build_object('username', username, 'code', code, 'role', role)
                            order by role desc, code nulls last, username), '[]'::jsonb)
  from app_users where active;
$$;

create or replace function login(p_username text, p_password text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare u app_users; t uuid;
begin
  select * into u from app_users where username = p_username and active;
  if not found or u.pw_hash <> crypt(p_password, u.pw_hash) then
    perform pg_sleep(1);
    raise exception 'bad_login';
  end if;
  delete from sessions where expires_at < now();
  insert into sessions(username) values (u.username) returning token into t;
  return jsonb_build_object('token', t, 'username', u.username, 'role', u.role, 'shipVia', u.ship_via,
    'code', u.code, 'phone', u.phone, 'mustChange', u.must_change,
    'settings', (select data from settings where id = 1));
end $$;

create or replace function logout(p_token uuid) returns void
language sql security definer set search_path = public, extensions as $$
  delete from sessions where token = p_token;
$$;

create or replace function change_password(p_token uuid, p_new text) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare u app_users;
begin
  u := _user(p_token);
  if length(coalesce(p_new, '')) < 4 then raise exception 'pw_too_short'; end if;
  update app_users set pw_hash = crypt(p_new, gen_salt('bf')), must_change = false where username = u.username;
end $$;

-- Phone -> server: queued work (events, stops, end-of-day, photos).
create or replace function push(p_token uuid, p_ops jsonb) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare u app_users; op jsonb; n int := 0; d date;
begin
  u := _user(p_token);
  for op in select value from jsonb_array_elements(p_ops) loop
    n := n + 1;
    if op->>'kind' = 'event' then
      insert into events(id, username, ts, type, data)
      values (op->>'id', u.username, (op->>'ts')::timestamptz, op->>'type', coalesce(op->'data', '{}'::jsonb))
      on conflict (id) do update set data = excluded.data;
    elsif op->>'kind' = 'photo' then
      insert into photos(id, username, data) values (op->>'id', u.username, op->>'data')
      on conflict (id) do nothing;
    elsif op->>'kind' = 'stop' and u.role = 'driver' then
      d := (op->>'invDate')::date;
      if not exists (select 1 from eod_reports where driver = u.username and date = d and locked) then
        insert into stops(invoice_no, driver, inv_date, data, updated_at)
        values (op->>'invoiceNo', u.username, d, op->'data', now())
        on conflict (invoice_no) do update set data = excluded.data, inv_date = excluded.inv_date, updated_at = now()
          where stops.driver = excluded.driver;
      end if;
    elsif op->>'kind' = 'eod' and u.role = 'driver' then
      d := (op->>'date')::date;
      insert into eod_reports(driver, date, data, locked, updated_at)
      values (u.username, d, op->'data', coalesce((op->'data'->>'locked')::boolean, false), now())
      on conflict (driver, date) do update set data = excluded.data, locked = excluded.locked, updated_at = now()
        where not eod_reports.locked;
    end if;
  end loop;
  return jsonb_build_object('ok', n);
end $$;

-- Server -> driver's phone (e.g. new phone, or admin unlocked the day).
create or replace function pull_driver(p_token uuid, p_dates jsonb) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare u app_users;
begin
  u := _user(p_token);
  return jsonb_build_object(
    'stops', coalesce((select jsonb_agg(jsonb_build_object('invoiceNo', invoice_no, 'data', data))
                       from stops where driver = u.username
                        and inv_date in (select x::date from jsonb_array_elements_text(p_dates) x)), '[]'::jsonb),
    'eods', coalesce((select jsonb_agg(jsonb_build_object('date', date, 'data', data, 'locked', locked))
                      from eod_reports where driver = u.username
                       and date in (select x::date from jsonb_array_elements_text(p_dates) x)), '[]'::jsonb),
    'settings', (select data from settings where id = 1));
end $$;

create or replace function get_photo(p_token uuid, p_id text) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare u app_users; r text;
begin
  u := _user(p_token);
  select data into r from photos where id = p_id and (username = u.username or u.role = 'admin');
  return r;
end $$;

-- ---------- admin ----------
create or replace function admin_overview(p_token uuid, p_date date) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
begin
  perform _admin(p_token);
  return jsonb_build_object(
    'users', (select jsonb_agg(jsonb_build_object('username', username, 'role', role, 'shipVia', ship_via, 'code', code,
                                                  'phone', phone, 'mustChange', must_change) order by code nulls last, username)
              from app_users where active),
    'stops', coalesce((select jsonb_agg(jsonb_build_object('invoiceNo', invoice_no, 'driver', driver, 'data', data))
                       from stops where inv_date = p_date), '[]'::jsonb),
    'eods', coalesce((select jsonb_agg(jsonb_build_object('driver', driver, 'data', data, 'locked', locked))
                      from eod_reports where date = p_date), '[]'::jsonb),
    'events', coalesce((select jsonb_agg(e.data || jsonb_build_object('synced', true) order by e.ts)
                        from events e where (e.ts at time zone 'Asia/Singapore')::date = p_date), '[]'::jsonb),
    'checks', coalesce((select jsonb_object_agg(key, checked) from return_checks where date = p_date), '{}'::jsonb),
    'settings', (select data from settings where id = 1));
end $$;

create or replace function admin_reset_password(p_token uuid, p_username text, p_new text) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  perform _admin(p_token);
  if length(coalesce(p_new, '')) < 4 then raise exception 'pw_too_short'; end if;
  update app_users set pw_hash = crypt(p_new, gen_salt('bf')), must_change = true where username = p_username;
  delete from sessions where username = p_username;
end $$;

create or replace function admin_unlock(p_token uuid, p_driver text, p_date date) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  perform _admin(p_token);
  update eod_reports set locked = false, data = jsonb_set(data, '{locked}', 'false'::jsonb), updated_at = now()
   where driver = p_driver and date = p_date;
end $$;

create or replace function admin_save_settings(p_token uuid, p_data jsonb) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  perform _admin(p_token);
  update settings set data = p_data where id = 1;
end $$;

create or replace function admin_set_check(p_token uuid, p_date date, p_key text, p_checked boolean) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare u app_users;
begin
  u := _admin(p_token);
  insert into return_checks(date, key, checked, by_user) values (p_date, p_key, p_checked, u.username)
  on conflict (date, key) do update set checked = excluded.checked, by_user = excluded.by_user, at = now();
end $$;

-- ---------- users (drivers from AutoCount Shipping Method + one admin) ----------
create or replace function seed_users() returns table(login_name text, driver_code text, temp_password text)
language plpgsql security definer set search_path = public, extensions as $$
declare r record; pw text;
begin
  for r in select * from (values
      ('admin',   'admin',  null::text,  null::text, null::text),
      ('久军',    'driver', 'D 久军',    'D003', '9859 4760'),
      ('士跃',    'driver', 'D 士跃',    'D010', '9035 9377'),
      ('David',   'driver', 'D David',   'D014', '8207 6787'),
      ('Hock',    'driver', 'D Hock',    'D016', '8766 4017'),
      ('金辉',    'driver', 'D 金辉',    'D018', '9175 8047'),
      ('阿海',    'driver', 'D 阿海',    'D028', '9374 9277'),
      ('曉中',    'driver', 'D 曉中',    'D032', '8192 2177'),
      ('阿华',    'driver', 'D 阿华',    'D037', '9298 4382'),
      ('Peng',    'driver', 'D Peng',    'D039', '9834 8511'),
      ('Ong',     'driver', 'D Ong',     'D046', '9101 7665'),
      ('Hoe',     'driver', 'D Hoe',     'D048', '8912 0089'),
      ('Jackson', 'driver', 'D Jackson', 'D049', '8389 6170'),
      ('Lam',     'driver', 'D Lam',     'D050', '016-9515681'),
      ('Tze Hua', 'driver', 'D Tze Hua', 'D051', '9616 1635')
    ) as v(un, rl, sv, cd, ph)
  loop
    if not exists (select 1 from app_users a where a.username = r.un) then
      pw := lpad((floor(random() * 1000000))::int::text, 6, '0');
      insert into app_users as a (username, role, ship_via, code, phone, pw_hash, must_change)
      values (r.un, r.rl, r.sv, r.cd, r.ph, crypt(pw, gen_salt('bf')), true);
      login_name := r.un; driver_code := r.cd; temp_password := pw;
      return next;
    end if;
  end loop;
end $$;

-- ---------- who may call what ----------
revoke execute on function _user(uuid), _admin(uuid), seed_users() from public, anon, authenticated;
grant execute on function list_drivers(), login(text, text), logout(uuid), change_password(uuid, text),
  push(uuid, jsonb), pull_driver(uuid, jsonb), get_photo(uuid, text),
  admin_overview(uuid, date), admin_reset_password(uuid, text, text), admin_unlock(uuid, text, date),
  admin_save_settings(uuid, jsonb), admin_set_check(uuid, date, text, boolean)
  to anon, authenticated;

-- Make the new functions visible to the app immediately.
notify pgrst, 'reload schema';

-- Temporary passwords for NEW users (copy them now; they are not stored in readable form).
select * from seed_users();
