-- Run on the migrated test database. No browser is contacted. All changes roll back.
begin;
insert into auth.users(id) values
 ('aaaaaaaa-0000-4000-8000-000000000001'), ('aaaaaaaa-0000-4000-8000-000000000002'),
 ('aaaaaaaa-0000-4000-8000-000000000003'), ('aaaaaaaa-0000-4000-8000-000000000004');
insert into public.municipal_offices(id, name, records) values
 ('bbbbbbbb-0000-4000-8000-000000000001','Push A','{"people":[],"workshops":[]}'),
 ('bbbbbbbb-0000-4000-8000-000000000002','Push B','{"people":[{"code":"OM-1"},{"code":"OM-2"}],"workshops":[]}');
insert into public.municipal_members(user_id,office_id,role) values
 ('aaaaaaaa-0000-4000-8000-000000000001','bbbbbbbb-0000-4000-8000-000000000001','staff'),
 ('aaaaaaaa-0000-4000-8000-000000000002','bbbbbbbb-0000-4000-8000-000000000001','supervisor'),
 ('aaaaaaaa-0000-4000-8000-000000000003','bbbbbbbb-0000-4000-8000-000000000001','director'),
 ('aaaaaaaa-0000-4000-8000-000000000004','bbbbbbbb-0000-4000-8000-000000000002','staff');
insert into public.municipal_portal_links(id,office_id,case_code,user_id) values
 ('cccccccc-0000-4000-8000-000000000001','bbbbbbbb-0000-4000-8000-000000000002','OM-1','aaaaaaaa-0000-4000-8000-000000000001'),
 ('cccccccc-0000-4000-8000-000000000002','bbbbbbbb-0000-4000-8000-000000000002','OM-2','aaaaaaaa-0000-4000-8000-000000000004');

set local role service_role;
do $$
declare
  staff uuid := 'aaaaaaaa-0000-4000-8000-000000000001';
  boss uuid := 'aaaaaaaa-0000-4000-8000-000000000002';
  director uuid := 'aaaaaaaa-0000-4000-8000-000000000003';
  other_user uuid := 'aaaaaaaa-0000-4000-8000-000000000004';
  a uuid := 'bbbbbbbb-0000-4000-8000-000000000001';
  b uuid := 'bbbbbbbb-0000-4000-8000-000000000002';
  link uuid := 'cccccccc-0000-4000-8000-000000000001';
  other_link uuid := 'cccccccc-0000-4000-8000-000000000002';
  sub jsonb := jsonb_build_object('endpoint','https://push.invalid/test-1',
    'keys',jsonb_build_object('p256dh',repeat('a',87),'auth',repeat('b',22)));
  second_sub jsonb := sub || '{"endpoint":"https://push.invalid/test-2"}';
  prefs jsonb := '{"kinds":["vacancy"],"daily":true,"instant":false,"digestAt":"08:30","quietStart":"21:00","quietEnd":"08:00"}';
  saved jsonb := jsonb_build_object('ok',true,'preferences',prefs);
  disabled jsonb := '{"ok":true,"preferences":null}';
  denied jsonb := '{"ok":false,"preferences":null}';
  actor text;
  first_job public.municipal_push_devices%rowtype;
  second_job public.municipal_push_devices%rowtype;
  retry public.municipal_push_devices%rowtype;
begin
  -- Never lease a real user's device as part of the queue tests.
  if exists (select 1 from public.municipal_push_devices where next_attempt <= statement_timestamp())
    then raise exception 'use a test queue without pending deliveries'; end if;
  foreach actor in array array['anon','authenticated'] loop
    if has_table_privilege(actor,'public.municipal_push_devices','select,insert,update,delete,truncate,references,trigger')
      or has_function_privilege(actor,'public.manage_municipal_push(uuid,uuid,text,text,jsonb,jsonb)','execute')
      or has_function_privilege(actor,'public.claim_municipal_push(integer)','execute')
      then raise exception 'unexpected client privilege for %',actor; end if;
  end loop;
  if not (select relrowsecurity from pg_class where oid = 'public.municipal_push_devices'::regclass)
    or exists (select 1 from pg_proc where oid in ('public.manage_municipal_push(uuid,uuid,text,text,jsonb,jsonb)'::regprocedure,
      'public.claim_municipal_push(integer)'::regprocedure) and prosecdef)
    then raise exception 'RLS or invoker mode missing'; end if;

  if public.manage_municipal_push(director,a,'staff','save',sub,prefs) is distinct from denied
    or public.manage_municipal_push(staff,b,'staff','save',sub,prefs) is distinct from denied
    or public.manage_municipal_push(staff,other_link,'beneficiary','save',sub,prefs) is distinct from denied
    or public.manage_municipal_push(staff,a,'other','save',sub,prefs) is distinct from denied
    or public.manage_municipal_push(staff,a,'staff','unknown',sub,prefs) is distinct from denied
    or public.manage_municipal_push(staff,a,'staff','save',sub - 'keys',prefs) is distinct from denied
    or public.manage_municipal_push(staff,a,'staff','save',sub || '{"endpoint":"http://push.invalid/test"}',prefs) is distinct from denied
    or public.manage_municipal_push(staff,a,'staff','save',sub,'{}') is distinct from denied
    then raise exception 'invalid registration'; end if;
  if public.manage_municipal_push(staff,a,'staff','save',sub,prefs) is distinct from saved
    then raise exception 'staff save'; end if;
  if public.manage_municipal_push(other_user,other_link,'beneficiary','save',sub,prefs) is distinct from denied
    or public.manage_municipal_push(boss,a,'staff','save',sub,prefs) is distinct from denied
    or public.manage_municipal_push(boss,a,'staff','status',sub,null) is distinct from disabled
    or public.manage_municipal_push(boss,a,'staff','disable',sub,null) is distinct from disabled
    then raise exception 'cross-account endpoint disclosure or takeover'; end if;
  if public.manage_municipal_push(staff,link,'beneficiary','save',sub,prefs) is distinct from saved
    then raise exception 'same user dual audience'; end if;
  if public.manage_municipal_push(staff,a,'staff','status',sub - 'keys',null) is distinct from saved
    or public.manage_municipal_push(staff,link,'beneficiary','status',sub,null) is distinct from saved
    then raise exception 'wrong status'; end if;

  -- Two competing consumers must never own the same live lease.
  update public.municipal_push_devices set next_attempt = statement_timestamp() -
    case when audience = 'staff' then interval '2 hours' else interval '1 hour' end where user_id = staff;
  if exists (select 1 from public.claim_municipal_push(0)) then raise exception 'zero claim'; end if;
  select * into strict first_job from public.claim_municipal_push(1);
  select * into strict second_job from public.claim_municipal_push(1);
  if first_job.audience <> 'staff' or second_job.audience <> 'beneficiary'
    or first_job.lease is null or second_job.lease is null or first_job.lease = second_job.lease
    or first_job.next_attempt <> statement_timestamp() + interval '3 minutes'
    or exists (select 1 from public.claim_municipal_push(10))
    then raise exception 'claim order or lease isolation'; end if;
  update public.municipal_push_devices set next_attempt = statement_timestamp() - interval '1 minute'
    where id = first_job.id;
  select * into strict retry from public.claim_municipal_push(1);
  if retry.id <> first_job.id or retry.lease is null or retry.lease = first_job.lease
    then raise exception 'expired lease not replaced'; end if;
  delete from public.municipal_push_devices where id = first_job.id and lease = first_job.lease;
  if found then raise exception 'stale worker removed current device'; end if;
  update public.municipal_push_devices set last_digest = date '2026-12-08', sent = array['notice-1']
    where id = retry.id and lease = retry.lease;
  if not found then raise exception 'worker did not own lease'; end if;
  if public.manage_municipal_push(staff,a,'staff','save',sub,prefs || '{"instant":true}') is distinct from
      jsonb_build_object('ok',true,'preferences',prefs || '{"instant":true}')
    then raise exception 'preferences edit'; end if;
  update public.municipal_push_devices set sent = '{}' where id = retry.id and lease = retry.lease;
  if found then raise exception 'edited device accepted stale completion'; end if;
  if not exists (select 1 from public.municipal_push_devices where id = retry.id and lease is null
      and last_digest = date '2026-12-08' and sent = array['notice-1'])
    then raise exception 'delivery history reset'; end if;
  if public.manage_municipal_push(staff,a,'staff','disable',sub,null) is distinct from disabled
    then raise exception 'disable'; end if;
  if public.manage_municipal_push(staff,a,'staff','status',sub,null) is distinct from disabled
    or public.manage_municipal_push(staff,link,'beneficiary','status',sub,null) is distinct from saved
    or public.manage_municipal_push(boss,a,'staff','save',sub,prefs) is distinct from denied
    then raise exception 'disable crossed audiences or released endpoint too early'; end if;
  if public.manage_municipal_link(other_user,b,'OM-1','revoke',null) is distinct from 'none'
    then raise exception 'link revoke'; end if;
  if exists (select 1 from public.municipal_push_devices where id = second_job.id)
    or public.manage_municipal_push(staff,link,'beneficiary','save',sub,prefs) is distinct from denied
    then raise exception 'orphaned beneficiary subscription'; end if;

  if public.manage_municipal_push(boss,a,'staff','save',sub,prefs) is distinct from saved
    or public.manage_municipal_push(other_user,b,'staff','save',second_sub,prefs) is distinct from saved
    then raise exception 'registration after release or second office failed'; end if;
end $$;

reset role;
update public.municipal_members set role = 'director' where user_id = 'aaaaaaaa-0000-4000-8000-000000000002';
delete from public.municipal_members where user_id = 'aaaaaaaa-0000-4000-8000-000000000004';
set local role service_role;
do $$
begin
  if exists (select 1 from public.municipal_push_devices where user_id in
    ('aaaaaaaa-0000-4000-8000-000000000002','aaaaaaaa-0000-4000-8000-000000000004'))
    then raise exception 'staff subscription survived removal or demotion'; end if;
end $$;
rollback;
