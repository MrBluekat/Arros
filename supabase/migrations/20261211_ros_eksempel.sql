-- Eksempelanalyse som alle innloggede kan lese (vises fra kontrollpanelet). Redigering skjer bare av eieren via ros-ai.
alter table public.ros_analyses add column if not exists eksempel boolean not null default false;
create policy "Alle innloggede kan lese eksempelanalysen" on public.ros_analyses
  for select to authenticated using (eksempel);

-- Eksempelet kan også leses av besøkende som ikke er logget inn, men bare disse kolonnene (ikke user_id, usage, spørsmål og svar).
create policy "Alle kan lese eksempelanalysen" on public.ros_analyses for select to anon using (eksempel);
revoke select on public.ros_analyses from anon;
grant select (id, title, status, event, result, research, profiler, sanitet, template_version, logo_data, eksempel, created_at, updated_at) on public.ros_analyses to anon;
