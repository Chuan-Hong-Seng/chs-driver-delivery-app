-- Copy of full Inistate entries (invoices, credit notes) so a refresh only downloads
-- the entries that changed. Inistate stays the source; this is a cache.
create table if not exists inistate_entries (
  module_id   text not null,
  entry_id    text not null,
  updated_at  text not null,          -- Inistate audit.updatedDate when this copy was taken
  data        jsonb not null,         -- classificationForm.default of the "view" form
  fetched_at  timestamptz not null default now(),
  primary key (module_id, entry_id)
);
