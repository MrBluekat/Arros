-- AI-kreditt per ROS-analyse (i øre) for å legge til hendelser med AI etter at analysen er ferdig.
alter table public.ros_analyses
  add column if not exists ai_kreditt_ore integer not null default 2000,
  add column if not exists ai_brukt_ore integer not null default 0;

-- Trekker faktisk kostnad atomisk. Overskrider kostnaden resten, trekkes bare resten (Arros tar mellomlegget).
-- Returnerer gjenværende kreditt i øre.
create or replace function public.bruk_ai_kreditt(p_id uuid, p_ore integer)
returns integer
language sql
security definer
set search_path = public
as $$
  update public.ros_analyses
     set ai_brukt_ore = least(ai_kreditt_ore, ai_brukt_ore + greatest(p_ore, 0))
   where id = p_id
  returning ai_kreditt_ore - ai_brukt_ore;
$$;
revoke execute on function public.bruk_ai_kreditt(uuid, integer) from public, anon, authenticated;
grant execute on function public.bruk_ai_kreditt(uuid, integer) to service_role;
