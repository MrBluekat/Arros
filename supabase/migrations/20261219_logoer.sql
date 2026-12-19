-- Logoer lagres én gang per kunde i et eget bibliotek. Analysen peker bare på logoen (logo_id),
-- så samme logo i 20 analyser lagres én gang, og kunden kan velge en tidligere logo med ett klikk.
create table if not exists public.logoer (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  data text not null check (length(data) <= 700000 and data ~ '^data:image/(png|jpeg|webp);base64,'),
  hash text not null check (length(hash) = 64),
  created_at timestamptz not null default now(),
  unique (user_id, hash)
);
create index if not exists logoer_user_idx on public.logoer (user_id, created_at desc);

alter table public.logoer enable row level security;
revoke all on public.logoer from anon, authenticated;
-- Nye logoer legges inn av ros-ai (som sjekker format og størrelse). Kunden kan lese og slette sine egne.
grant select, delete on public.logoer to authenticated;
create policy "Les egne logoer" on public.logoer for select to authenticated using (user_id = auth.uid());
create policy "Slett egne logoer" on public.logoer for delete to authenticated using (user_id = auth.uid());

-- Høyst 20 logoer per kunde.
create or replace function public.logoer_maks() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.logoer where user_id = new.user_id) >= 20 then
    raise exception 'Du kan ha høyst 20 logoer. Slett en du ikke bruker.';
  end if;
  return new;
end $$;
revoke execute on function public.logoer_maks() from public, anon, authenticated;
drop trigger if exists logoer_maks on public.logoer;
create trigger logoer_maks before insert on public.logoer for each row execute function public.logoer_maks();

alter table public.ros_analyses add column if not exists logo_id uuid references public.logoer (id) on delete set null;
create index if not exists ros_analyses_logo_idx on public.ros_analyses (logo_id);

-- Eksempelanalysens logo kan leses av alle (også besøkende som ikke er logget inn).
grant select (logo_id) on public.ros_analyses to anon;
grant select on public.logoer to anon;
create policy "Alle kan lese logoen til eksempelanalysen" on public.logoer for select to anon, authenticated
  using (exists (select 1 from public.ros_analyses r where r.logo_id = logoer.id and r.eksempel));

-- Flytt logoer som ligger i analysene over i biblioteket.
insert into public.logoer (user_id, data, hash)
  select distinct on (user_id, encode(extensions.digest(logo_data, 'sha256'), 'hex'))
         user_id, logo_data, encode(extensions.digest(logo_data, 'sha256'), 'hex')
  from public.ros_analyses where logo_data is not null
  on conflict (user_id, hash) do nothing;
update public.ros_analyses r set logo_id = l.id, logo_data = null
  from public.logoer l
  where r.logo_data is not null and l.user_id = r.user_id and l.hash = encode(extensions.digest(r.logo_data, 'sha256'), 'hex');
