-- Kjørt mot Supabase-prosjektet Arros 2026-12-07.
alter table public.profiles add column ros_credits integer not null default 0 check (ros_credits >= 0);

create table public.ros_analyses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  status text not null default 'sporsmal'
    check (status in ('sporsmal','analyserer','tiltak','oppsummerer','ferdig','feil')),
  event jsonb not null,
  questions jsonb,
  answers jsonb,
  result jsonb not null default '{}'::jsonb,
  usage jsonb not null default '{}'::jsonb,
  model text,
  template_version text,
  disclaimer_version text,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.ros_analyses (user_id, created_at desc);
alter table public.ros_analyses enable row level security;
create policy "Les egne ROS-analyser" on public.ros_analyses
  for select to authenticated using ((select auth.uid()) = user_id);
revoke insert, update, delete on public.ros_analyses from authenticated, anon;
revoke select on public.ros_analyses from anon;
create trigger ros_analyses_updated_at before update on public.ros_analyses
  for each row execute function public.touch_updated_at();

create or replace function public.use_ros_credit(p_user uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare r text; c int;
begin
  select role, ros_credits into r, c from public.profiles where id = p_user for update;
  if r = 'admin' then return true; end if;
  if coalesce(c,0) < 1 then return false; end if;
  update public.profiles set ros_credits = ros_credits - 1 where id = p_user;
  return true;
end; $$;
revoke execute on function public.use_ros_credit(uuid) from public, anon, authenticated;
grant execute on function public.use_ros_credit(uuid) to service_role;
