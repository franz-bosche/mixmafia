-- Kit del venerdì (funzione "fridays"). Si può rieseguire senza danni. Stessa tabella di schema.sql.
create table if not exists public.mm_kits (
  friday  date primary key,
  items   jsonb not null,
  at      timestamptz not null default now()
);
alter table public.mm_kits enable row level security;
