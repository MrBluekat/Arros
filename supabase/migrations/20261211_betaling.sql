-- Betaling: fast pris, rabattkoder og kjøpslogg.
-- Alt skrives bare av serverfunksjonene (service_role). Kunder kan lese sine egne kjøp.

-- Innstillinger (én rad): pris per analyse i øre eks. mva.
create table if not exists public.innstillinger (
  id boolean primary key default true check (id),
  pris_ore_eks_mva integer not null default 199000 check (pris_ore_eks_mva >= 0),
  mva_prosent integer not null default 25 check (mva_prosent between 0 and 100),
  updated_at timestamptz not null default now()
);
insert into public.innstillinger (id) values (true) on conflict do nothing;
alter table public.innstillinger enable row level security;
create policy "Alle kan lese pris" on public.innstillinger for select to anon, authenticated using (true);
revoke insert, update, delete on public.innstillinger from anon, authenticated;

-- Rabattkoder
create table if not exists public.rabattkoder (
  id uuid primary key default gen_random_uuid(),
  kode text not null unique check (kode = upper(kode) and length(kode) between 3 and 40),
  type text not null check (type in ('prosent','belop','gratis')),
  verdi integer not null default 0 check (verdi >= 0),          -- prosent (0–100) eller øre eks. mva
  maks_bruk integer check (maks_bruk is null or maks_bruk > 0),  -- totalt, null = ubegrenset
  maks_per_bruker integer not null default 1 check (maks_per_bruker > 0),
  brukt integer not null default 0,
  gyldig_til timestamptz,
  aktiv boolean not null default true,
  notat text,
  created_at timestamptz not null default now()
);
alter table public.rabattkoder enable row level security;
revoke all on public.rabattkoder from anon, authenticated;

-- Kjøpslogg. user_id settes til null når kontoen slettes, så kjøpet beholdes for bokføring (5 år).
create table if not exists public.kjop (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  epost text,
  navn text,
  organisasjon text,
  antall integer not null default 1 check (antall > 0),
  pris_ore_eks_mva integer not null,
  rabatt_ore integer not null default 0,
  mva_ore integer not null,
  total_ore integer not null,                 -- inkl. mva, det kunden betaler
  rabattkode text,
  leverandor text not null check (leverandor in ('stripe','vipps','gratis')),
  status text not null default 'opprettet' check (status in ('opprettet','betalt','avbrutt','refundert')),
  ekstern_id text,                            -- Stripe Checkout Session / Vipps-referanse
  betaling_ref text,                          -- Stripe PaymentIntent o.l.
  created_at timestamptz not null default now(),
  betalt_at timestamptz
);
create index if not exists kjop_user_idx on public.kjop (user_id, created_at desc);
create unique index if not exists kjop_ekstern_idx on public.kjop (ekstern_id) where ekstern_id is not null;
alter table public.kjop enable row level security;
create policy "Les egne kjøp" on public.kjop for select to authenticated using ((select auth.uid()) = user_id);
revoke insert, update, delete on public.kjop from anon, authenticated;
revoke select on public.kjop from anon;

-- Fullfører et kjøp én gang: markerer betalt, gir kreditt og teller rabattkoden.
-- Trygg å kalle flere ganger (f.eks. når Stripe sender samme hendelse på nytt).
create or replace function public.fullfor_kjop(p_kjop uuid, p_ref text default null)
returns boolean language plpgsql security definer set search_path = '' as $$
declare k public.kjop;
begin
  update public.kjop set status = 'betalt', betalt_at = now(), betaling_ref = coalesce(p_ref, betaling_ref)
    where id = p_kjop and status = 'opprettet' returning * into k;
  if not found then return false; end if;
  if k.user_id is not null then
    update public.profiles set ros_credits = ros_credits + k.antall where id = k.user_id;
  end if;
  if k.rabattkode is not null then
    update public.rabattkoder set brukt = brukt + 1 where kode = k.rabattkode;
  end if;
  return true;
end; $$;
revoke execute on function public.fullfor_kjop(uuid, text) from public, anon, authenticated;
grant execute on function public.fullfor_kjop(uuid, text) to service_role;
