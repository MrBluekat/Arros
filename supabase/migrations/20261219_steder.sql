-- «Mine steder»: kundens egne stedsprofiler (f.eks. en arena med mange arrangementer i året).
-- Valgfritt for kunden. Profilen kopieres inn i analysen når den lages, så senere endringer ikke endrer gamle analyser.
create table public.steder (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  navn text not null check (char_length(navn) between 1 and 150),
  adresse jsonb not null check (jsonb_typeof(adresse) = 'object' and pg_column_size(adresse) < 2000),
  omrade text not null default '' check (char_length(omrade) <= 200),
  miljo text not null default '' check (char_length(miljo) <= 80),
  felter jsonb not null default '{}'::jsonb check (jsonb_typeof(felter) = 'object' and pg_column_size(felter) < 40000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index steder_user_idx on public.steder (user_id, navn);

alter table public.steder enable row level security;
create policy "Egne steder: les" on public.steder for select to authenticated using (user_id = (select auth.uid()));
create policy "Egne steder: lag" on public.steder for insert to authenticated with check (user_id = (select auth.uid()));
create policy "Egne steder: endre" on public.steder for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "Egne steder: slett" on public.steder for delete to authenticated using (user_id = (select auth.uid()));

revoke all on table public.steder from anon;
grant select, insert, update, delete on table public.steder to authenticated;

-- Oppdatert-tidspunkt og et tak på 50 steder per bruker.
create or replace function public.steder_for_lagring() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  new.updated_at := now();
  if tg_op = 'INSERT' and (select count(*) from public.steder where user_id = new.user_id) >= 50 then
    raise exception 'Du kan ha høyst 50 lagrede steder.';
  end if;
  return new;
end $$;
create trigger steder_for_lagring before insert or update on public.steder
  for each row execute function public.steder_for_lagring();
