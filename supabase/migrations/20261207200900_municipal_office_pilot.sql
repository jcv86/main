-- One shared pilot per office. Only the server can read membership or save a revision.
create table public.municipal_offices (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 120),
  revision integer not null default 0 check (revision >= 0),
  records jsonb not null default '{"people":[],"workshops":[]}'::jsonb
    check (jsonb_typeof(records -> 'people') = 'array' and jsonb_typeof(records -> 'workshops') = 'array'
           and records ?& array['people','workshops']),
  updated_at timestamptz not null default now()
);

create table public.municipal_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  office_id uuid not null references public.municipal_offices(id),
  role text not null check (role in ('staff', 'director'))
);
create index municipal_members_office_idx on public.municipal_members(office_id);
alter table public.municipal_offices enable row level security;
alter table public.municipal_members enable row level security;
revoke all on public.municipal_offices, public.municipal_members from public, anon, authenticated;
grant select on public.municipal_offices, public.municipal_members to service_role;
grant update on public.municipal_offices to service_role;

create function public.save_municipal_revision(p_user uuid, p_office uuid, p_revision integer, p_records jsonb)
returns boolean language plpgsql security invoker set search_path = '' as $$
begin
  perform 1 from public.municipal_members
    where user_id = p_user and office_id = p_office and role = 'staff'
    for share;
  if not found then return false; end if;
  update public.municipal_offices
    set records = p_records, revision = revision + 1, updated_at = now()
    where id = p_office and revision = p_revision;
  return found;
end;
$$;
revoke all on function public.save_municipal_revision(uuid,uuid,integer,jsonb) from public, anon, authenticated;
grant execute on function public.save_municipal_revision(uuid,uuid,integer,jsonb) to service_role;
