-- Membership and operational aliases are provisioned by an administrator, never by the panel.
alter table public.municipal_members
  add column display_name text check (length(btrim(display_name)) between 1 and 80),
  drop constraint municipal_members_role_check,
  add constraint municipal_members_role_check check (role in ('staff', 'supervisor', 'director'));

-- The server has validated an individual intent. Re-check the live role and recipients
-- inside the existing revision lock, so a concurrent departure or demotion cannot grant access.
create or replace function public.save_municipal_revision(p_user uuid, p_office uuid, p_revision integer, p_records jsonb)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare
  prior_records jsonb;
  actor_role text;
  eligible text[];
begin
  select records into prior_records from public.municipal_offices
    where id = p_office and revision = p_revision for update;
  if not found then return false; end if;

  select array_agg(user_id::text), max(role) filter (where user_id = p_user)
    into eligible, actor_role
    from (select user_id, role from public.municipal_members
          where office_id = p_office and role in ('staff', 'supervisor')
          order by user_id for share) roster;
  if actor_role is null then return false; end if;

  if exists (
    with previous as (
      select item ->> 'code' as code, item ->> 'ownerId' as owner_id,
             coalesce(item #>> '{history,-1,next}', item ->> 'date') as due
      from jsonb_array_elements(prior_records -> 'people') item
    ), proposed as (
      select item ->> 'code' as code, item ->> 'ownerId' as owner_id
      from jsonb_array_elements(p_records -> 'people') item
    )
    select 1 from previous p full join proposed n on n.code = p.code
    where n.code is null or (n.owner_id is distinct from p.owner_id and (
      p.due = '' or
      (n.owner_id is not null and not (n.owner_id = any(eligible))) or
      (actor_role = 'staff' and (n.owner_id is distinct from p_user::text or p.owner_id = any(eligible)))
    ))
  ) then return false; end if;

  update public.municipal_offices
    set records = p_records, revision = revision + 1, updated_at = now()
    where id = p_office and revision = p_revision;
  return found;
end;
$$;
revoke all on function public.save_municipal_revision(uuid,uuid,integer,jsonb) from public, anon, authenticated;
grant execute on function public.save_municipal_revision(uuid,uuid,integer,jsonb) to service_role;
