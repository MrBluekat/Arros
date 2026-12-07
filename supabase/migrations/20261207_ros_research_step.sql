-- Kjørt mot Supabase-prosjektet Arros 2026-12-07.
alter table public.ros_analyses add column research jsonb not null default '{}'::jsonb;
alter table public.ros_analyses drop constraint ros_analyses_status_check;
alter table public.ros_analyses add constraint ros_analyses_status_check
  check (status in ('research','detaljer','sporsmal','analyserer','tiltak','oppsummerer','ferdig','feil'));
alter table public.ros_analyses alter column status set default 'research';
