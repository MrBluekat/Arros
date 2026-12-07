-- Kjørt mot Supabase-prosjektet Arros 2026-12-07.
-- Lagrer at brukeren har bekreftet ansvarsfraskrivelsen før ny ROS-analyse.
create table public.disclaimer_acceptances (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  version text not null,
  context text not null default 'ny_ros',
  accepted_at timestamptz not null default now()
);
create index on public.disclaimer_acceptances (user_id);
alter table public.disclaimer_acceptances enable row level security;
create policy "Registrer egen bekreftelse" on public.disclaimer_acceptances
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Les egne bekreftelser" on public.disclaimer_acceptances
  for select to authenticated using ((select auth.uid()) = user_id);
-- Revisjonsspor: kan ikke endres eller slettes fra nettsiden, tidspunkt settes av serveren.
revoke update, delete on public.disclaimer_acceptances from authenticated, anon;
revoke insert, select on public.disclaimer_acceptances from anon;
revoke insert on public.disclaimer_acceptances from authenticated;
grant insert (version, context) on public.disclaimer_acceptances to authenticated;
