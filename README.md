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
