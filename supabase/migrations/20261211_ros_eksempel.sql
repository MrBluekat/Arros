-- Eksempelanalyse som alle innloggede kan lese (vises fra kontrollpanelet). Redigering skjer bare av eieren via ros-ai.
alter table public.ros_analyses add column if not exists eksempel boolean not null default false;
create policy "Alle innloggede kan lese eksempelanalysen" on public.ros_analyses
  for select to authenticated using (eksempel);
