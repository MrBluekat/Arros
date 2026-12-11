-- Refusjoner fra Stripe (charge.refunded).
alter table public.kjop add column if not exists refundert_ore integer not null default 0;
alter table public.kjop add column if not exists refundert_at timestamptz;
alter table public.kjop add column if not exists analyser_trukket integer not null default 0;
create index if not exists kjop_betaling_ref_idx on public.kjop (betaling_ref) where betaling_ref is not null;

-- Full refusjon: status refundert, og analyser fra kjøpet som ikke er brukt, trekkes tilbake.
-- Delvis refusjon: bare beløpet registreres. Trygg å kalle flere ganger.
create or replace function public.refunder_kjop(p_ref text, p_refundert_ore integer, p_full boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare k public.kjop; trekk int := 0; har int;
begin
  select * into k from public.kjop where betaling_ref = p_ref for update;
  if not found then return jsonb_build_object('funnet', false); end if;
  update public.kjop set refundert_ore = greatest(refundert_ore, p_refundert_ore), refundert_at = coalesce(refundert_at, now()) where id = k.id;
  if p_full and k.status = 'betalt' then
    if k.user_id is not null then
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
