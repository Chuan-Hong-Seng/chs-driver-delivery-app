-- Admin corrections to a driver's day. Every change keeps the old and new value.
create table if not exists amendments (
  id       bigserial primary key,
  driver   text not null,
  date     date not null,
  target   text not null check (target in ('stop', 'eod')),
  ref      text not null,              -- invoice number, or the date for the closing
  before   jsonb,
  after    jsonb not null,
  note     text not null,
  by_user  text not null,
  at       timestamptz not null default now()
);
create index if not exists amendments_driver_date on amendments(driver, date);

-- Invoice number on the cached Inistate entry, to find an invoice by its number.
alter table inistate_entries add column if not exists document_id text;
create index if not exists inistate_entries_doc on inistate_entries(module_id, document_id);

create index if not exists stops_driver_date on stops(driver, inv_date);
create index if not exists events_user_ts on events(username, ts);
