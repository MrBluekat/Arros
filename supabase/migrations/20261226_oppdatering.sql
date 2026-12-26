-- Oppdatering av en ferdig analyse: én er inkludert per analyse, flere kjøpes for 49 kr stk. og ligger i en pott på kontoen.
alter table public.kjop drop constraint if exists kjop_produkt_check;
alter table public.kjop add constraint kjop_produkt_check check (produkt in ('analyse', 'engelsk', 'oppdatering'));
alter table public.profiles add column if not exists oppdatering_kreditt integer not null default 0 check (oppdatering_kreditt >= 0);
grant select (oppdatering_kreditt) on public.profiles to authenticated;

-- Fullfører et kjøp én gang: analyser gir analysekreditt, engelsk gir 10 sammendrag, oppdatering gir 1 oppdatering per stk.
create or replace function public.fullfor_kjop(p_kjop uuid, p_ref text default null)
returns boolean language plpgsql security definer set search_path = '' as $$
declare k public.kjop;
begin
  update public.kjop set status = 'betalt', betalt_at = now(), betaling_ref = coalesce(p_ref, betaling_ref)
    where id = p_kjop and status = 'opprettet' returning * into k;
  if not found then return false; end if;
  if k.user_id is not null then
    if k.produkt = 'engelsk' then
      update public.profiles set engelsk_kreditt = engelsk_kreditt + 10 * k.antall where id = k.user_id;
    elsif k.produkt = 'oppdatering' then
      update public.profiles set oppdatering_kreditt = oppdatering_kreditt + k.antall where id = k.user_id;
    else
      update public.profiles set ros_credits = ros_credits + k.antall where id = k.user_id;
    end if;
  end if;
  if k.rabattkode is not null then
    update public.rabattkoder set brukt = brukt + 1 where kode = k.rabattkode;
  end if;
  return true;
end; $$;
revoke execute on function public.fullfor_kjop(uuid, text) from public, anon, authenticated;
grant execute on function public.fullfor_kjop(uuid, text) to service_role;

-- Full refusjon trekker tilbake det som ikke er brukt.
create or replace function public.refunder_kjop(p_ref text, p_refundert_ore integer, p_full boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare k public.kjop; trekk int := 0; har int;
begin
  select * into k from public.kjop where betaling_ref = p_ref for update;
  if not found then return jsonb_build_object('funnet', false); end if;
  update public.kjop set refundert_ore = greatest(refundert_ore, p_refundert_ore), refundert_at = coalesce(refundert_at, now()) where id = k.id;
  if p_full and k.status = 'betalt' then
    if k.user_id is not null then
      if k.produkt = 'engelsk' then
        select engelsk_kreditt into har from public.profiles where id = k.user_id for update;
        trekk := least(10 * k.antall, coalesce(har, 0));
        update public.profiles set engelsk_kreditt = engelsk_kreditt - trekk where id = k.user_id;
      elsif k.produkt = 'oppdatering' then
        select oppdatering_kreditt into har from public.profiles where id = k.user_id for update;
        trekk := least(k.antall, coalesce(har, 0));
        update public.profiles set oppdatering_kreditt = oppdatering_kreditt - trekk where id = k.user_id;
      else
        select ros_credits into har from public.profiles where id = k.user_id for update;
        trekk := least(k.antall, coalesce(har, 0));
        update public.profiles set ros_credits = ros_credits - trekk where id = k.user_id;
      end if;
    end if;
    update public.kjop set status = 'refundert', analyser_trukket = trekk where id = k.id;
  end if;
  return jsonb_build_object('funnet', true, 'trukket', trekk);
end; $$;
revoke execute on function public.refunder_kjop(text, integer, boolean) from public, anon, authenticated;
grant execute on function public.refunder_kjop(text, integer, boolean) to service_role;

create or replace function public.bruk_oppdatering_kreditt(p_user uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set oppdatering_kreditt = oppdatering_kreditt - 1 where id = p_user and oppdatering_kreditt > 0;
  return found;
end; $$;
create or replace function public.gi_tilbake_oppdatering_kreditt(p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set oppdatering_kreditt = oppdatering_kreditt + 1 where id = p_user;
end; $$;
revoke execute on function public.bruk_oppdatering_kreditt(uuid) from public, anon, authenticated;
revoke execute on function public.gi_tilbake_oppdatering_kreditt(uuid) from public, anon, authenticated;
grant execute on function public.bruk_oppdatering_kreditt(uuid) to service_role;
grant execute on function public.gi_tilbake_oppdatering_kreditt(uuid) to service_role;
