-- Read receipts are private to one account, audience and office or portal link.
-- Revoking a link also removes its receipts, even if the same case is linked again.
create table public.municipal_notification_reads (
  user_id uuid not null references auth.users(id) on delete cascade,
  audience text not null,
  office_id uuid references public.municipal_offices(id) on delete cascade,
  link_id uuid references public.municipal_portal_links(id) on delete cascade,
  scope_id uuid generated always as (coalesce(office_id, link_id)) stored,
  read_hashes text[] not null,
  primary key (user_id, audience, scope_id),
  check ((audience = 'staff' and office_id is not null and link_id is null)
      or (audience = 'beneficiary' and link_id is not null and office_id is null)),
  check (array_ndims(read_hashes) = 1 and cardinality(read_hashes) between 1 and 16384
    and octet_length(array_to_string(read_hashes, ',', '!')) = 65 * cardinality(read_hashes) - 1
    and array_to_string(read_hashes, ',', '!') ~ '^[a-f0-9]{64}(,[a-f0-9]{64})*$')
);
create index municipal_notification_reads_link_idx on public.municipal_notification_reads(link_id) where link_id is not null;
alter table public.municipal_notification_reads enable row level security;
revoke all on public.municipal_notification_reads from public, anon, authenticated;
grant select, insert, update on public.municipal_notification_reads to service_role;

-- NULL rejects the request. An empty array is a successful sync with no active reads.
create function public.sync_municipal_reads(
  p_user uuid, p_scope uuid, p_audience text, p_active text[], p_read text[]
) returns text[] language plpgsql security invoker set search_path = '' as $$
declare
  saved text[];
begin
  if p_active is null or p_read is null
    or cardinality(p_active) > 4096 or cardinality(p_read) > 4096
    or array_ndims(p_active) > 1 or array_ndims(p_read) > 1
    then return null; end if;
  if exists (select 1 from unnest(p_active || p_read) h where h is null or h !~ '^[a-f0-9]{64}$')
    or not (p_read <@ p_active) then return null; end if;

  if p_audience = 'beneficiary' then
    perform 1 from public.municipal_portal_links
      where id = p_scope and user_id = p_user for share;
  elsif p_audience = 'staff' then
    perform 1 from public.municipal_members
      where office_id = p_scope and user_id = p_user and role in ('staff', 'supervisor') for share;
  else
    return null;
  end if;
  if not found then return null; end if;

  if cardinality(p_read) = 0 then
    select read_hashes into saved from public.municipal_notification_reads
      where user_id = p_user and audience = p_audience and scope_id = p_scope;
  else
    -- Merge against the locked row, including a concurrent first insert. A filtered
    -- or stale active list only restricts the response and never prunes stored reads.
    insert into public.municipal_notification_reads as prior (user_id, audience, office_id, link_id, read_hashes)
      values (p_user, p_audience, case when p_audience = 'staff' then p_scope end,
              case when p_audience = 'beneficiary' then p_scope end,
              array(select distinct h from unnest(p_read) h))
      on conflict (user_id, audience, scope_id) do update set read_hashes = array(
        select h from unnest(excluded.read_hashes || prior.read_hashes) with ordinality as merged(h, n)
        group by h order by min(n) limit 16384
      )
      returning read_hashes into saved;
  end if;
  return array(select unnest(saved) intersect select unnest(p_active) order by 1);
end;
$$;

revoke all on function public.sync_municipal_reads(uuid,uuid,text,text[],text[]) from public, anon, authenticated;
grant execute on function public.sync_municipal_reads(uuid,uuid,text,text[],text[]) to service_role;
