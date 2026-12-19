# Arros

ROS-analyse for arrangementer, bygget med AI.

- **Frontend:** statiske sider på GitHub Pages (`index.html`, `logg-inn.html`, `panel.html`)
- **Backend:** Supabase (Auth + Postgres med Row Level Security)
- **Design:** samme designsystem som Arlogg. 10 fargetemaer × lys/mørk i `css/themes.css`, generert av `scripts/gen_themes.py`

## Sikkerhet
- `js/config.js` inneholder bare den publiserbare Supabase-nøkkelen. Den skal være offentlig.
- **Aldri** legg `service_role`-nøkkel, API-nøkler til AI eller andre hemmeligheter i dette repoet. Slike hører hjemme i Supabase Edge Functions / secrets.
- Brukere kan bare lese og endre sin egen profil, og kan ikke endre sin egen rolle.

## Database
Migrasjoner ligger i `supabase/migrations/`.

## Sikkerhet i nettleseren (CSP)

Alle HTML-sidene har en innholdspolicy i en `<meta http-equiv="Content-Security-Policy">`-tag øverst i `<head>`.
Den tillater bare kode, skrifter og CSS fra arros.events, og nettverkskall bare til Supabase-prosjektet, Geonorge og Photon.

- Skriv aldri kode direkte i HTML-en (`<script>…</script>` eller `onclick="…"`). Legg den i `js/sider/` eller `js/`.
- Biblioteker ligger i `js/vendor/` med versjon i filnavnet (se `js/vendor/README.md`). Ikke last noe fra CDN.
- Skriftene ligger i `fonts/`.
- Trenger siden en ny ekstern tjeneste, må policyen oppdateres i alle HTML-filene samtidig. Test med `scripts/t_csp.py`.
