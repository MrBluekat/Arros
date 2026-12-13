-- Anonym trafikkstatistikk uten informasjonskapsler.
-- Besøkende kjennes bare igjen innenfor ett døgn: «besokende» er en hash av IP-adresse, nettleser og et
-- hemmelig døgnsalt som lages i edge-funksjonen. IP-adressen lagres aldri.
create table if not exists public.besok (
  id uuid primary key,
  created_at timestamptz not null default now(),
  dag date not null default (now() at time zone 'Europe/Oslo')::date,
  besokende text not null,
  sti text not null,
  henvisning text,
  enhet text,
  sekunder integer not null default 0
);
create index if not exists besok_dag_idx on public.besok (dag);
create index if not exists besok_besokende_idx on public.besok (besokende, created_at);
alter table public.besok enable row level security;
revoke all on table public.besok from anon, authenticated;

-- Statistikk for de siste p_dager dagene (Oslo-tid). Et besøk (økt) er sidevisninger fra samme besøkende
-- uten mer enn 30 minutters pause.
create or replace function public.trafikk_statistikk(p_dager integer)
returns jsonb
language sql
security definer
set search_path = ''
as $$
  with fra as (
    select ((now() at time zone 'Europe/Oslo')::date - (greatest(1, least(p_dager, 400)) - 1)) as d
  ),
  v as (
    select b.* from public.besok b, fra where b.dag >= fra.d
  ),
  ordnet as (
    select v.*,
      case when lag(v.created_at) over (partition by v.besokende order by v.created_at) is null
             or v.created_at - lag(v.created_at) over (partition by v.besokende order by v.created_at) > interval '30 minutes'
           then 1 else 0 end as ny_okt
    from v
  ),
  merket as (
    select ordnet.*, sum(ny_okt) over (partition by besokende order by created_at) as okt_nr from ordnet
  ),
  okter as (
    select besokende, okt_nr, min(dag) as dag, count(*) as sider, sum(least(sekunder, 1800)) as sekunder
    from merket group by besokende, okt_nr
  ),
  dager as (
    select g::date as dag from fra, generate_series(fra.d, (now() at time zone 'Europe/Oslo')::date, interval '1 day') g
  )
  select jsonb_build_object(
    'fra', (select d from fra),
    'visninger', (select count(*) from v),
    'unike', (select count(distinct (besokende, dag)) from v),
    'okter', (select count(*) from okter),
    'snitt_sekunder_okt', (select coalesce(round(avg(sekunder)), 0) from okter),
    'snitt_sider_okt', (select coalesce(round(avg(sider)::numeric, 1), 0) from okter),
    'enkeltside_andel', (select coalesce(round(100.0 * count(*) filter (where sider = 1) / nullif(count(*), 0)), 0) from okter),
    'per_dag', (select coalesce(jsonb_agg(jsonb_build_object(
        'dag', dager.dag,
        'visninger', (select count(*) from v where v.dag = dager.dag),
        'unike', (select count(distinct besokende) from v where v.dag = dager.dag)
      ) order by dager.dag), '[]'::jsonb) from dager),
    'sider', (select coalesce(jsonb_agg(x order by (x->>'visninger')::int desc), '[]'::jsonb) from (
        select jsonb_build_object('sti', sti, 'visninger', count(*), 'unike', count(distinct (besokende, dag)),
          'snitt_sekunder', round(avg(least(sekunder, 1800)))) as x
        from v group by sti order by count(*) desc limit 15) s),
    'henvisninger', (select coalesce(jsonb_agg(x order by (x->>'visninger')::int desc), '[]'::jsonb) from (
        select jsonb_build_object('kilde', coalesce(henvisning, 'Direkte / ukjent'), 'visninger', count(*)) as x
        from v group by coalesce(henvisning, 'Direkte / ukjent') order by count(*) desc limit 10) h),
    'enheter', (select coalesce(jsonb_agg(x order by (x->>'visninger')::int desc), '[]'::jsonb) from (
        select jsonb_build_object('enhet', coalesce(enhet, 'ukjent'), 'visninger', count(*)) as x
        from v group by coalesce(enhet, 'ukjent') order by count(*) desc) e)
  );
$$;
revoke all on function public.trafikk_statistikk(integer) from public, anon, authenticated;
