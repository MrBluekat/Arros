-- Ekstra sikring (forsvar i dybden): fjerner tabelltilganger som nettleseren ikke trenger.
-- RLS stoppet allerede disse, men uten tilgang i bunnen er det ingenting å lekke selv om en policy skulle bli feil.
revoke all on table public.profiles from anon;
revoke all on table public.kjop from anon;
revoke all on table public.disclaimer_acceptances from anon;
revoke all on table public.kontakt_meldinger from anon, authenticated;
revoke all on table public.rabattkoder from anon, authenticated;
