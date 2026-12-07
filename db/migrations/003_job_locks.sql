-- One row per background job; a run takes the lock until locked_until so runs never overlap.
create table if not exists job_locks (
  name         text primary key,
  locked_until timestamptz not null
);
