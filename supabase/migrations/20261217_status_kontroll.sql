-- Nytt steg «kontroll» (kontroll av sammenheng) mellom oppsummering og ferdig analyse.
alter table public.ros_analyses drop constraint ros_analyses_status_check;
alter table public.ros_analyses add constraint ros_analyses_status_check
  check (status = any (array['research','detaljer','sporsmal','analyserer','tiltak','oppsummerer','kontroll','ferdig','feil']));
