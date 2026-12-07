-- One browser subscription may serve both audiences of the same account.
create table public.municipal_push_devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  audience text not null check (audience in ('staff', 'beneficiary')),
  scope_id uuid not null,
  member_id uuid generated always as (case when audience = 'staff' then user_id end) stored
    references public.municipal_members(user_id) on delete cascade,
  link_id uuid generated always as (case when audience = 'beneficiary' then scope_id end) stored
    references public.municipal_portal_links(id) on delete cascade,
  endpoint text not null check (octet_length(endpoint) <= 2048 and endpoint ~ '^https://[^/[:space:]]+/[^[:space:]]+$'),
  subscription jsonb not null check (jsonb_typeof(subscription) = 'object'
    and octet_length(subscription::text) <= 4096 and (subscription ->> 'endpoint') is not distinct from endpoint),
  preferences jsonb not null check (jsonb_typeof(preferences) = 'object' and octet_length(preferences::text) <= 2048),
  last_digest date,
  sent text[] not null default '{}',
  next_attempt timestamptz not null default now(),
  lease uuid,
  unique (endpoint, audience)
);
create index municipal_push_queue_idx on public.municipal_push_devices(next_attempt, id);
create index municipal_push_member_idx on public.municipal_push_devices(member_id) where member_id is not null;
create index municipal_push_link_idx on public.municipal_push_devices(link_id) where link_id is not null;
alter table public.municipal_push_devices enable row level security;
revoke all on public.municipal_push_devices from public, anon, authenticated;
grant select, insert, update, delete on public.municipal_push_devices to service_role;

-- Deletes cascade above. Changing office or losing operational access also cancels
-- in-flight leases without affecting a personal beneficiary subscription.
create function public.cancel_municipal_staff_push() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  delete from public.municipal_push_devices where member_id = old.user_id and scope_id = old.office_id;
  return null;
end;
$$;
revoke all on function public.cancel_municipal_staff_push() from public, anon, authenticated;
grant execute on function public.cancel_municipal_staff_push() to service_role;
create trigger municipal_push_membership_change after update of office_id, role on public.municipal_members
  for each row when (old.office_id is distinct from new.office_id or new.role not in ('staff','supervisor'))
  execute function public.cancel_municipal_staff_push();

create function public.manage_municipal_push(
  p_user uuid, p_scope uuid, p_audience text, p_action text, p_subscription jsonb, p_preferences jsonb
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  denied constant jsonb := '{"ok":false,"preferences":null}';
  target text := p_subscription ->> 'endpoint';
  prefs jsonb;
begin
  if p_action is null or p_action not in ('status','save','disable')
    or jsonb_typeof(p_subscription -> 'endpoint') is distinct from 'string'
    or octet_length(p_subscription::text) > 4096 or octet_length(target) > 2048
    or target !~ '^https://[^/[:space:]]+/[^[:space:]]+$'
    then return denied; end if;

  if p_audience = 'beneficiary' then
    perform 1 from public.municipal_portal_links where id = p_scope and user_id = p_user for share;
  elsif p_audience = 'staff' then
    perform 1 from public.municipal_members where office_id = p_scope and user_id = p_user
      and role in ('staff','supervisor') for share;
  else
    return denied;
  end if;
  if not found then return denied; end if;

  if p_action = 'status' then
    select preferences into prefs from public.municipal_push_devices
      where user_id = p_user and audience = p_audience and scope_id = p_scope and endpoint = target;
    return jsonb_build_object('ok', true, 'preferences', prefs);
  end if;

  -- Serialize even the first registration across different audience rows. The
  -- service validates allowed push hosts and the cryptographic keys before save.
  perform pg_advisory_xact_lock(hashtextextended(target, 0));
  if p_action = 'disable' then
    delete from public.municipal_push_devices
      where user_id = p_user and audience = p_audience and scope_id = p_scope and endpoint = target;
    return jsonb_build_object('ok', true, 'preferences', null);
  end if;

  if jsonb_typeof(p_subscription #> '{keys,p256dh}') is distinct from 'string'
    or jsonb_typeof(p_subscription #> '{keys,auth}') is distinct from 'string'
    or p_subscription #>> '{keys,p256dh}' !~ '^[A-Za-z0-9_-]{87}=?$'
    or p_subscription #>> '{keys,auth}' !~ '^[A-Za-z0-9_-]{22}(==)?$'
    or jsonb_typeof(p_preferences) is distinct from 'object' or octet_length(p_preferences::text) > 2048
    or jsonb_typeof(p_preferences -> 'kinds') is distinct from 'array'
    or jsonb_typeof(p_preferences -> 'instant') is distinct from 'boolean'
    or jsonb_typeof(p_preferences -> 'daily') is distinct from 'boolean'
    or exists (select 1 from unnest(array['digestAt','quietStart','quietEnd']) k
      where coalesce(p_preferences ->> k, '') !~ '^([01][0-9]|2[0-3]):(00|15|30|45)$')
    then return denied; end if;
  if exists (select 1 from jsonb_array_elements(p_preferences -> 'kinds') k where jsonb_typeof(k) <> 'string')
    or exists (select 1 from public.municipal_push_devices where endpoint = target and user_id <> p_user)
    then return denied; end if;

  insert into public.municipal_push_devices as device (user_id, audience, scope_id, endpoint, subscription, preferences)
    values (p_user, p_audience, p_scope, target, p_subscription, p_preferences)
    on conflict (endpoint, audience) do update
      set subscription = excluded.subscription, preferences = excluded.preferences, lease = null, next_attempt = now()
      where device.user_id = excluded.user_id and device.scope_id = excluded.scope_id
    returning preferences into prefs;
  if not found then return denied; end if;
  return jsonb_build_object('ok', true, 'preferences', prefs);
end;
$$;

-- A failed worker's lease expires with next_attempt. Completion must compare both
-- id and lease, so a reclaimed, edited or disabled device rejects stale writes.
create function public.claim_municipal_push(p_limit integer)
returns setof public.municipal_push_devices language sql security invoker set search_path = '' as $$
  with due as materialized (
    select d.id, d.next_attempt from public.municipal_push_devices d
    where d.next_attempt <= statement_timestamp() and (
      (d.audience = 'staff' and exists (
        select 1 from public.municipal_members m where m.user_id = d.user_id and m.office_id = d.scope_id
          and m.role in ('staff','supervisor')
      )) or (d.audience = 'beneficiary' and exists (
        select 1 from public.municipal_portal_links l where l.id = d.scope_id and l.user_id = d.user_id
      ))
    )
    order by d.next_attempt, d.id
    limit greatest(0, least(coalesce(p_limit, 0), 100))
    for update of d skip locked
  ), claimed as (
    update public.municipal_push_devices d
      set next_attempt = statement_timestamp() + interval '3 minutes', lease = gen_random_uuid()
      from due where d.id = due.id returning d.*
  )
  select c.* from claimed c join due on due.id = c.id order by due.next_attempt, due.id;
$$;

revoke all on function public.manage_municipal_push(uuid,uuid,text,text,jsonb,jsonb),
  public.claim_municipal_push(integer) from public, anon, authenticated;
grant execute on function public.manage_municipal_push(uuid,uuid,text,text,jsonb,jsonb),
  public.claim_municipal_push(integer) to service_role;
