-- Kjørt mot Supabase-prosjektet Arros 2026-12-07.
alter table public.ros_analyses add column profiler jsonb not null default '{}'::jsonb;
alter table public.ros_analyses add column sanitet jsonb not null default '{}'::jsonb;
