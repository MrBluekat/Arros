-- Trafikk siste 24 timer (rullerende), med søyler per time. Samme form som trafikk_statistikk.
create or replace function public.trafikk_siste_24t()
returns jsonb language sql security definer set search_path to '' as $$
  with v as (
    select b.* from public.besok b where b.created_at >= now() - interval '24 hours'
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
    select besokende, okt_nr, count(*) as sider, sum(least(sekunder, 1800)) as sekunder
    from merket group by besokende, okt_nr
  ),
  timer as (
    select g as t from generate_series(date_trunc('hour', now()) - interval '23 hours', date_trunc('hour', now()), interval '1 hour') g
  )
  select jsonb_build_object(
    'fra', now() - interval '24 hours',
    'visninger', (select count(*) from v),
    'unike', (select count(distinct besokende) from v),
    'okter', (select count(*) from okter),
    'snitt_sekunder_okt', (select coalesce(round(avg(sekunder)), 0) from okter),
    'snitt_sider_okt', (select coalesce(round(avg(sider)::numeric, 1), 0) from okter),
    'enkeltside_andel', (select coalesce(round(100.0 * count(*) filter (where sider = 1) / nullif(count(*), 0)), 0) from okter),
    'per_time', (select coalesce(jsonb_agg(jsonb_build_object(
        'time', timer.t,
        'visninger', (select count(*) from v where date_trunc('hour', v.created_at) = timer.t),
        'unike', (select count(distinct besokende) from v where date_trunc('hour', v.created_at) = timer.t)
      ) order by timer.t), '[]'::jsonb) from timer),
    'sider', (select coalesce(jsonb_agg(x order by (x->>'visninger')::int desc), '[]'::jsonb) from (
        select jsonb_build_object('sti', sti, 'visninger', count(*), 'unike', count(distinct besokende),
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
revoke all on function public.trafikk_siste_24t() from public, anon, authenticated;
grant execute on function public.trafikk_siste_24t() to service_role;
