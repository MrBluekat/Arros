-- Logo til forsiden og eksportteller (versjonsnummer) for ROS-analyser.
alter table public.ros_analyses
  add column if not exists logo_data text,
  add column if not exists eksport_antall integer not null default 0;

-- Øker eksporttelleren atomisk og returnerer ny verdi (1 = første eksport = versjon 1.0).
create or replace function public.neste_eksport(p_id uuid)
returns integer
language sql
security definer
set search_path = public
as $$
  update public.ros_analyses set eksport_antall = eksport_antall + 1 where id = p_id returning eksport_antall;
$$;
revoke execute on function public.neste_eksport(uuid) from public, anon, authenticated;
grant execute on function public.neste_eksport(uuid) to service_role;
