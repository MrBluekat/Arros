-- Tilleggskjøp: 10 engelske sammendrag til én analyse (59 kr inkl. mva).
-- kjop.produkt skiller analyser fra tillegg; analyse_id sier hvilken analyse tillegget gjelder.
alter table public.kjop add column if not exists produkt text not null default 'analyse' check (produkt in ('analyse', 'engelsk'));
alter table public.kjop add column if not exists analyse_id uuid references public.ros_analyses (id) on delete set null;
-- Ekstra engelske sammendrag kjøpt til analysen (i tillegg til de 5 som er med).
alter table public.ros_analyses add column if not exists engelsk_ekstra integer not null default 0 check (engelsk_ekstra >= 0);

-- Fullfører et kjøp én gang: analyser gir kreditt på profilen, tillegg gir 10 sammendrag per stk. på analysen.
create or replace function public.fullfor_kjop(p_kjop uuid, p_ref text default null)
returns boolean language plpgsql security definer set search_path = '' as $$
declare k public.kjop;
begin
  update public.kjop set status = 'betalt', betalt_at = now(), betaling_ref = coalesce(p_ref, betaling_ref)
    where id = p_kjop and status = 'opprettet' returning * into k;
  if not found then return false; end if;
  if k.produkt = 'engelsk' then
    if k.analyse_id is not null then
      update public.ros_analyses set engelsk_ekstra = engelsk_ekstra + 10 * k.antall where id = k.analyse_id;
    end if;
  elsif k.user_id is not null then
    update public.profiles set ros_credits = ros_credits + k.antall where id = k.user_id;
  end if;
  if k.rabattkode is not null then
    update public.rabattkoder set brukt = brukt + 1 where kode = k.rabattkode;
  end if;
  return true;
end; $$;
revoke execute on function public.fullfor_kjop(uuid, text) from public, anon, authenticated;
grant execute on function public.fullfor_kjop(uuid, text) to service_role;

-- Full refusjon trekker tilbake det som ikke er brukt: analyser fra profilen, eller ubrukte engelske sammendrag fra analysen.
create or replace function public.refunder_kjop(p_ref text, p_refundert_ore integer, p_full boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare k public.kjop; trekk int := 0; har int; brukt int; ekstra int;
begin
  select * into k from public.kjop where betaling_ref = p_ref for update;
  if not found then return jsonb_build_object('funnet', false); end if;
  update public.kjop set refundert_ore = greatest(refundert_ore, p_refundert_ore), refundert_at = coalesce(refundert_at, now()) where id = k.id;
  if p_full and k.status = 'betalt' then
    if k.produkt = 'engelsk' then
      if k.analyse_id is not null then
        select engelsk_ekstra, coalesce(jsonb_array_length(result -> 'engelske'), 0) into ekstra, brukt
          from public.ros_analyses where id = k.analyse_id for update;
        trekk := least(10 * k.antall, greatest(0, 5 + coalesce(ekstra, 0) - coalesce(brukt, 0)), coalesce(ekstra, 0));
        update public.ros_analyses set engelsk_ekstra = engelsk_ekstra - trekk where id = k.analyse_id;
      end if;
    elsif k.user_id is not null then
      select ros_credits into har from public.profiles where id = k.user_id for update;
      trekk := least(k.antall, coalesce(har, 0));
      update public.profiles set ros_credits = ros_credits - trekk where id = k.user_id;
    end if;
    update public.kjop set status = 'refundert', analyser_trukket = trekk where id = k.id;
  end if;
  return jsonb_build_object('funnet', true, 'trukket', trekk);
end; $$;
revoke execute on function public.refunder_kjop(text, integer, boolean) from public, anon, authenticated;
grant execute on function public.refunder_kjop(text, integer, boolean) to service_role;
