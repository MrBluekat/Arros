-- Engelske sammendrag: kjøpte sammendrag ligger i en pott på kontoen og kan brukes på alle analysene.
-- Hver analyse har 5 inkludert; utover det trekkes ett fra potten per sammendrag (i ros-ai).
-- Erstatter engelsk_ekstra per analyse (20261219_engelsk_tillegg), som aldri ble tatt i bruk.
alter table public.profiles add column if not exists engelsk_kreditt integer not null default 0 check (engelsk_kreditt >= 0);
grant select (engelsk_kreditt) on public.profiles to authenticated;
alter table public.ros_analyses drop column if exists engelsk_ekstra;

-- Fullfører et kjøp én gang: analyser gir analysekreditt, tillegget gir 10 engelske sammendrag per stk. på kontoen.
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

-- Full refusjon trekker tilbake det som ikke er brukt: analyser eller engelske sammendrag fra kontoen.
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

-- Trekker ett sammendrag fra potten (true hvis det var noe å trekke), og gir det tilbake hvis AI-en feiler.
create or replace function public.bruk_engelsk_kreditt(p_user uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set engelsk_kreditt = engelsk_kreditt - 1 where id = p_user and engelsk_kreditt > 0;
  return found;
end; $$;
create or replace function public.gi_tilbake_engelsk_kreditt(p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set engelsk_kreditt = engelsk_kreditt + 1 where id = p_user;
end; $$;
revoke execute on function public.bruk_engelsk_kreditt(uuid) from public, anon, authenticated;
revoke execute on function public.gi_tilbake_engelsk_kreditt(uuid) from public, anon, authenticated;
grant execute on function public.bruk_engelsk_kreditt(uuid) to service_role;
grant execute on function public.gi_tilbake_engelsk_kreditt(uuid) to service_role;
