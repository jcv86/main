-- Run only on the migrated test database. All fixtures are rolled back.
begin;
insert into auth.users(id) values ('aaaaaaaa-0000-4000-8000-000000000001'),('aaaaaaaa-0000-4000-8000-000000000002');
insert into public.municipal_offices(id,name) values ('bbbbbbbb-0000-4000-8000-000000000001','Piloto A'),('bbbbbbbb-0000-4000-8000-000000000002','Piloto B');
insert into public.municipal_members values ('aaaaaaaa-0000-4000-8000-000000000001','bbbbbbbb-0000-4000-8000-000000000001','staff'),('aaaaaaaa-0000-4000-8000-000000000002','bbbbbbbb-0000-4000-8000-000000000001','director');

insert into auth.users(id) values ('aaaaaaaa-0000-4000-8000-000000000003'),('aaaaaaaa-0000-4000-8000-000000000004'),('aaaaaaaa-0000-4000-8000-000000000005');
insert into public.municipal_members(user_id, office_id, role, display_name) values
 ('aaaaaaaa-0000-4000-8000-000000000003','bbbbbbbb-0000-4000-8000-000000000001','supervisor','Jefatura de prueba'),
 ('aaaaaaaa-0000-4000-8000-000000000004','bbbbbbbb-0000-4000-8000-000000000002','staff','Otra oficina'),
 ('aaaaaaaa-0000-4000-8000-000000000005','bbbbbbbb-0000-4000-8000-000000000001','staff','Atención de prueba');
set local role service_role;
do $$
declare
  a uuid := 'aaaaaaaa-0000-4000-8000-000000000001';
  d uuid := 'aaaaaaaa-0000-4000-8000-000000000002';
  s uuid := 'aaaaaaaa-0000-4000-8000-000000000003';
  f uuid := 'aaaaaaaa-0000-4000-8000-000000000004';
  b uuid := 'aaaaaaaa-0000-4000-8000-000000000005';
  o uuid := 'bbbbbbbb-0000-4000-8000-000000000001';
  r jsonb := '{"people":[{"code":"OM-101","date":"2026-12-08","history":[]},{"code":"OM-102","date":"2026-12-08","history":[{"outcome":"hired","day":"2026-10-05","hireDate":"2026-10-01","next":""}]}],"workshops":[]}';
  claimed jsonb := jsonb_set(r,'{people,0,ownerId}',to_jsonb(a));
  moved jsonb := jsonb_set(r,'{people,0,ownerId}',to_jsonb(b));
begin
  if public.save_municipal_revision(d,o,0,r) or public.save_municipal_revision(f,o,0,r) then raise exception 'unauthorized'; end if;
  if not public.save_municipal_revision(s,o,0,r) then raise exception 'supervisor write'; end if;
  if public.save_municipal_revision(a,o,1,moved) then raise exception 'staff delegate'; end if;
  if not public.save_municipal_revision(a,o,1,claimed) then raise exception 'self claim'; end if;
  if public.save_municipal_revision(b,o,2,moved) or public.save_municipal_revision(a,o,2,r) then raise exception 'staff transfer'; end if;
  if public.save_municipal_revision(s,o,1,moved) then raise exception 'stale revision'; end if;
  if public.save_municipal_revision(s,o,2,jsonb_set(moved,'{people,1,ownerId}',to_jsonb(a))) then raise exception 'closed case'; end if;
  if public.save_municipal_revision(s,o,2,jsonb_set(moved,'{people,0,ownerId}',to_jsonb(f))) then raise exception 'foreign recipient'; end if;
  if public.save_municipal_revision(s,o,2,jsonb_set(moved,'{people,0,ownerId}',to_jsonb(d))) then raise exception 'director recipient'; end if;
  if not public.save_municipal_revision(s,o,2,moved) then raise exception 'valid transfer'; end if;
  if not public.save_municipal_revision(s,o,3,r) then raise exception 'release'; end if;
  r := jsonb_set(r, '{goals}', '{"2026-12":{"hires":3,"participants":8,"interviews":6}}');
  if public.save_municipal_revision(a,o,4,r) then raise exception 'staff changed goals'; end if;
  if not public.save_municipal_revision(s,o,4,r) then raise exception 'supervisor goal edit'; end if;
  if public.save_municipal_revision(a,o,5,r - 'goals') then raise exception 'staff removed goals'; end if;
  r := jsonb_set(r,'{people,1,retention}', '[{"checkpoint":30,"result":"retained","day":"2026-10-31"}]');
  if not public.save_municipal_revision(a,o,5,r) then raise exception 'staff retention'; end if;
  if has_function_privilege('authenticated','public.save_municipal_revision(uuid,uuid,integer,jsonb)','execute')
    or has_function_privilege('anon','public.save_municipal_revision(uuid,uuid,integer,jsonb)','execute')
    then raise exception 'public write'; end if;
end $$;
select revision as valid_writes from public.municipal_offices where id='bbbbbbbb-0000-4000-8000-000000000001';
rollback;
