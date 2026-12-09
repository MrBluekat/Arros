-- Meldinger fra kontaktskjemaet på forsiden. Skrives bare av edge-funksjonen «kontakt» (service_role).
create table if not exists public.kontakt_meldinger (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  navn text not null,
  epost text not null,
  melding text not null,
  ip_hash text,
  sendt boolean not null default false
);
alter table public.kontakt_meldinger enable row level security;
-- Ingen policyer: verken anonyme eller innloggede brukere kan lese eller skrive direkte.
create index if not exists kontakt_meldinger_ip_tid on public.kontakt_meldinger (ip_hash, created_at);
