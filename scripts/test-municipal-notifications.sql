-- Use an isolated migrated database. All accounts, links and reads are rolled back.
begin;
insert into auth.users(id) values
 ('aaaaaaaa-0000-4000-8000-000000000001'), ('aaaaaaaa-0000-4000-8000-000000000002'),
 ('aaaaaaaa-0000-4000-8000-000000000003'), ('aaaaaaaa-0000-4000-8000-000000000004');
insert into public.municipal_offices(id,name,records) values
 ('bbbbbbbb-0000-4000-8000-000000000001','Oficina de prueba A',
  '{"people":[{"code":"OM-1","date":"2026-12-08","history":[]}],"workshops":[]}'),
 ('bbbbbbbb-0000-4000-8000-000000000002','Oficina de prueba B',
  '{"people":[{"code":"OM-2","date":"2026-12-08","history":[]}],"workshops":[]}');
insert into public.municipal_members(user_id,office_id,role) values
 ('aaaaaaaa-0000-4000-8000-000000000001','bbbbbbbb-0000-4000-8000-000000000001','staff'),
 ('aaaaaaaa-0000-4000-8000-000000000002','bbbbbbbb-0000-4000-8000-000000000001','supervisor'),
 ('aaaaaaaa-0000-4000-8000-000000000003','bbbbbbbb-0000-4000-8000-000000000001','director');
-- Deliberately reuse an office UUID for a beneficiary link to exercise audience isolation.
insert into public.municipal_portal_links(id,office_id,case_code,user_id) values
 ('bbbbbbbb-0000-4000-8000-000000000001','bbbbbbbb-0000-4000-8000-000000000002','OM-2','aaaaaaaa-0000-4000-8000-000000000001'),
 ('cccccccc-0000-4000-8000-000000000002','bbbbbbbb-0000-4000-8000-000000000001','OM-1','aaaaaaaa-0000-4000-8000-000000000004');

set local role service_role;
do $$
declare
  staff uuid := 'aaaaaaaa-0000-4000-8000-000000000001';
  boss uuid := 'aaaaaaaa-0000-4000-8000-000000000002';
  director uuid := 'aaaaaaaa-0000-4000-8000-000000000003';
  person uuid := 'aaaaaaaa-0000-4000-8000-000000000004';
  a uuid := 'bbbbbbbb-0000-4000-8000-000000000001';
  b uuid := 'bbbbbbbb-0000-4000-8000-000000000002';
  link uuid := 'cccccccc-0000-4000-8000-000000000002';
  x text := repeat('a',64);
  y text := repeat('b',64);
  z text := repeat('c',64);
  empty_ids text[] := '{}';
  actor text;
  before_offices jsonb;
begin
  select jsonb_agg(o order by id) into before_offices from public.municipal_offices o where id in (a,b);
  foreach actor in array array['authenticated','anon'] loop
    if has_table_privilege(actor,'public.municipal_notification_reads','select,insert,update,delete,truncate,references,trigger')
      or has_function_privilege(actor,'public.sync_municipal_reads(uuid,uuid,text,text[],text[])','execute')
      then raise exception 'unexpected client privilege for %', actor; end if;
  end loop;
  if not (select relrowsecurity from pg_class where oid = 'public.municipal_notification_reads'::regclass)
    or (select prosecdef from pg_proc where oid = 'public.sync_municipal_reads(uuid,uuid,text,text[],text[])'::regprocedure)
    then raise exception 'RLS or invoker mode missing'; end if;

  if public.sync_municipal_reads(director,a,'staff',array[x],array[x]) is not null
    or public.sync_municipal_reads(staff,b,'staff',array[x],array[x]) is not null
    or public.sync_municipal_reads(person,a,'staff',array[x],array[x]) is not null
    or public.sync_municipal_reads(person,a,'beneficiary',array[x],array[x]) is not null
    or public.sync_municipal_reads(staff,link,'beneficiary',array[x],array[x]) is not null
    or public.sync_municipal_reads(staff,a,'director',array[x],array[x]) is not null
    or public.sync_municipal_reads(null,a,'staff',array[x],array[x]) is not null
    then raise exception 'invalid user, scope or audience'; end if;
  if public.sync_municipal_reads(staff,a,'staff',array[x],array[y]) is not null
    or public.sync_municipal_reads(staff,a,'staff',array['plaintext'],array['plaintext']) is not null
    or public.sync_municipal_reads(staff,a,'staff',array[x,null],array[x]) is not null
    or public.sync_municipal_reads(staff,a,'staff',array[x],null) is not null
    or public.sync_municipal_reads(staff,a,'staff',array[upper(x)],empty_ids) is not null
    or public.sync_municipal_reads(staff,a,'staff',array[[x]],empty_ids) is not null
    or public.sync_municipal_reads(staff,a,'staff',array_fill(x,array[4097]),empty_ids) is not null
    then raise exception 'invalid input accepted'; end if;
  if public.sync_municipal_reads(staff,a,'staff',array[x],empty_ids) is distinct from empty_ids
    or exists (select 1 from public.municipal_notification_reads where user_id = staff)
    then raise exception 'empty sync must not persist anything'; end if;

  if public.sync_municipal_reads(staff,a,'staff',array[x,x,y],array[x,x]) is distinct from array[x]
    then raise exception 'duplicate receipt'; end if;
  -- A second tab marks y, then an older tab sees and marks only x again.
  if public.sync_municipal_reads(staff,a,'staff',array[y],array[y]) is distinct from array[y]
    then raise exception 'filtered tab'; end if;
  if public.sync_municipal_reads(staff,a,'staff',array[x],array[x]) is distinct from array[x]
    then raise exception 'stale tab'; end if;
  if public.sync_municipal_reads(staff,a,'staff',empty_ids,empty_ids) is distinct from empty_ids
    then raise exception 'empty filter'; end if;
  if public.sync_municipal_reads(staff,a,'staff',array[z,y,x,x],empty_ids) is distinct from array[x,y]
    or (select cardinality(read_hashes) from public.municipal_notification_reads
        where user_id = staff and audience = 'staff' and scope_id = a) is distinct from 2
    then raise exception 'lost or duplicated reads'; end if;
  if public.sync_municipal_reads(boss,a,'staff',array[x,y,z],array[z]) is distinct from array[z]
    or public.sync_municipal_reads(staff,a,'beneficiary',array[x,y,z],array[z]) is distinct from array[z]
    or public.sync_municipal_reads(person,link,'beneficiary',array[x,y,z],array[y]) is distinct from array[y]
    then raise exception 'account or audience isolation'; end if;

  if public.manage_municipal_link(boss,a,'OM-1','revoke',null) is distinct from 'none'
    then raise exception 'fixture revocation failed'; end if;
  if public.sync_municipal_reads(person,link,'beneficiary',array[y],empty_ids) is not null
    or public.sync_municipal_reads(person,link,'beneficiary',array[x],array[x]) is not null
    or exists (select 1 from public.municipal_notification_reads where link_id = link)
    then raise exception 'revoked beneficiary access or orphaned reads'; end if;
  if (select jsonb_agg(o order by id) from public.municipal_offices o where id in (a,b)) is distinct from before_offices
    then raise exception 'office data or revision changed'; end if;
end $$;

reset role;
update public.municipal_members set role = 'director' where user_id = 'aaaaaaaa-0000-4000-8000-000000000001';
set local role service_role;
do $$
declare
  staff uuid := 'aaaaaaaa-0000-4000-8000-000000000001';
  a uuid := 'bbbbbbbb-0000-4000-8000-000000000001';
  x text := repeat('a',64);
begin
  if public.sync_municipal_reads(staff,a,'staff',array[x],'{}') is not null
    or public.sync_municipal_reads(staff,a,'staff',array[x],array[x]) is not null
    then raise exception 'demoted staff still has access'; end if;
end $$;
rollback;
