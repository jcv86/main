-- A pending invitation stores only a SHA-256 digest. A successful claim erases it.
create table public.municipal_portal_links (
  id uuid primary key default gen_random_uuid(),
  office_id uuid not null references public.municipal_offices(id) on delete cascade,
  case_code text not null,
  user_id uuid unique references auth.users(id) on delete cascade,
  token_hash text unique check (token_hash ~ '^[a-f0-9]{64}$'),
  expires_at timestamptz,
  unique (office_id, case_code),
  check ((user_id is null and token_hash is not null and expires_at is not null)
      or (user_id is not null and token_hash is null and expires_at is null))
);
alter table public.municipal_portal_links enable row level security;
revoke all on public.municipal_portal_links from public, anon, authenticated;
grant select, insert, update, delete on public.municipal_portal_links to service_role;

-- All writers lock the office before the link, including when a digest is rotated.
create function public.manage_municipal_link(p_user uuid, p_office uuid, p_code text, p_action text, p_hash text)
returns text language plpgsql security invoker set search_path = '' as $$
declare
  roster jsonb;
  person jsonb;
  link public.municipal_portal_links%rowtype;
begin
  select records -> 'people' into roster from public.municipal_offices where id = p_office for update;
  if not found then return 'error'; end if;
  perform 1 from public.municipal_members where user_id = p_user and office_id = p_office
    and role in ('staff', 'supervisor') for share;
  if not found then return 'error'; end if;
  select item into person from jsonb_array_elements(roster) item where item ->> 'code' = p_code;
  if not found then return 'error'; end if;
  select * into link from public.municipal_portal_links where office_id = p_office and case_code = p_code for update;
  if p_action = 'status' then
    if link.user_id is not null then return 'linked'; end if;
    if link.expires_at > clock_timestamp() then return 'pending'; end if;
    return 'none';
  elsif p_action = 'revoke' then
    delete from public.municipal_portal_links where id = link.id;
    return 'none';
  elsif p_action = 'issue' and link.user_id is null and p_hash ~ '^[a-f0-9]{64}$'
    and coalesce(person #>> '{history,-1,next}', person ->> 'date', '') <> '' then
    insert into public.municipal_portal_links (office_id, case_code, token_hash, expires_at)
      values (p_office, p_code, p_hash, clock_timestamp() + interval '15 minutes')
      on conflict (office_id, case_code) do update set token_hash = excluded.token_hash, expires_at = excluded.expires_at;
    return 'pending';
  end if;
  return 'error';
exception when unique_violation then return 'error';
end;
$$;

create function public.claim_municipal_link(p_user uuid, p_hash text)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare
  office uuid;
  roster jsonb;
begin
  if p_user is null then return false; end if;
  select office_id into office from public.municipal_portal_links where token_hash = p_hash;
  if not found then return false; end if;
  select records -> 'people' into roster from public.municipal_offices where id = office for update;
  if not found then return false; end if;
  update public.municipal_portal_links l set user_id = p_user, token_hash = null, expires_at = null
    where l.office_id = office and l.token_hash = p_hash and l.user_id is null and l.expires_at > clock_timestamp()
    and exists (select 1 from jsonb_array_elements(roster) p where p ->> 'code' = l.case_code
      and coalesce(p #>> '{history,-1,next}', p ->> 'date', '') <> '');
  return found;
exception when unique_violation or foreign_key_violation then return false;
end;
$$;

-- The server derives the label and verifies the target against the current personal projection.
-- Recheck the link and snapshot under lock before appending to that case alone.
create function public.append_municipal_portal_update(p_user uuid, p_link uuid, p_revision integer, p_update jsonb)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare
  office uuid;
  roster jsonb;
  code text;
  item_index bigint;
  updates jsonb;
begin
  if jsonb_typeof(p_update) is distinct from 'object' then return false; end if;
  if p_update - array['id','day','kind','target','label'] <> '{}'::jsonb
    or exists (select 1 from unnest(array['id','day','kind','target','label']) k
      where jsonb_typeof(p_update -> k) is distinct from 'string' or btrim(p_update ->> k) = '')
    or p_update ->> 'kind' not in ('completed','help','vacancy','workshop')
    or length(p_update ->> 'target') > 80 or length(p_update ->> 'label') > 500
    or length(p_update ->> 'id') > 80 or p_update ->> 'day' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
    then return false; end if;

  select office_id into office from public.municipal_portal_links where id = p_link and user_id = p_user;
  if not found then return false; end if;
  select records -> 'people' into roster from public.municipal_offices
    where id = office and revision = p_revision for update;
  if not found then return false; end if;
  select case_code into code from public.municipal_portal_links
    where id = p_link and user_id = p_user and office_id = office for update;
  if not found then return false; end if;
  select n - 1, coalesce(p -> 'portalUpdates', '[]'::jsonb) into item_index, updates
    from jsonb_array_elements(roster) with ordinality as people(p,n)
    where p ->> 'code' = code and coalesce(p #>> '{history,-1,next}', p ->> 'date', '') <> '';
  if not found then return false; end if;
  if exists (
    select 1 from jsonb_array_elements(updates) u
    where u ->> 'id' = p_update ->> 'id' or (u ->> 'kind' = p_update ->> 'kind' and (
      u ->> 'target' = p_update ->> 'target' or (u ->> 'kind' = 'help' and
        (u ->> 'reviewed' is null or u ->> 'day' = p_update ->> 'day'))))
  ) then return false; end if;

  update public.municipal_offices
    set records = jsonb_set(records, array['people',item_index::text,'portalUpdates'], updates || jsonb_build_array(p_update)),
        revision = revision + 1, updated_at = clock_timestamp()
    where id = office and revision = p_revision;
  return found;
end;
$$;

revoke all on function public.manage_municipal_link(uuid,uuid,text,text,text),
  public.claim_municipal_link(uuid,text), public.append_municipal_portal_update(uuid,uuid,integer,jsonb)
  from public, anon, authenticated;
grant execute on function public.manage_municipal_link(uuid,uuid,text,text,text),
  public.claim_municipal_link(uuid,text), public.append_municipal_portal_update(uuid,uuid,integer,jsonb)
  to service_role;
