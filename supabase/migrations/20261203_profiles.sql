-- Kjørt mot Supabase-prosjektet Arros 2026-12-03.
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  full_name text,
  organization text,
  role text not null default 'user' check (role in ('user','admin')),
  color_theme text not null default 'arlogg',
  color_mode text not null default 'dark' check (color_mode in ('dark','light')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
create policy "Les egen profil" on public.profiles
  for select to authenticated using ((select auth.uid()) = id);
create policy "Oppdater egen profil" on public.profiles
  for update to authenticated
  using ((select auth.uid()) = id) with check ((select auth.uid()) = id);
-- Brukere kan bare endre ufarlige kolonner (ikke role/email/id)
revoke update on public.profiles from authenticated, anon;
grant update (full_name, organization, color_theme, color_mode) on public.profiles to authenticated;
revoke insert, delete on public.profiles from authenticated, anon;

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email, full_name, organization)
  values (new.id, new.email,
    coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name'),
    new.raw_user_meta_data->>'organization');
  return new;
end; $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end; $$;
create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.touch_updated_at();
revoke execute on function public.handle_new_user() from public, anon, authenticated;
