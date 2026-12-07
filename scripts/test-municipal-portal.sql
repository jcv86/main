-- Run against an isolated migrated database. No fixture survives the transaction.
begin;
insert into auth.users(id) values
 ('aaaaaaaa-0000-4000-8000-000000000001'), ('aaaaaaaa-0000-4000-8000-000000000002'),
 ('aaaaaaaa-0000-4000-8000-000000000003'), ('aaaaaaaa-0000-4000-8000-000000000004'),
 ('aaaaaaaa-0000-4000-8000-000000000005');
insert into public.municipal_offices(id,name,records) values
 ('bbbbbbbb-0000-4000-8000-000000000001','Piloto A',
  '{"people":[{"code":"OM-1","date":"2026-12-08","history":[]},{"code":"OM-2","date":"2026-12-08","history":[]},{"code":"OM-3","date":"2026-12-08","history":[{"next":""}]}],"workshops":[]}'),
 ('bbbbbbbb-0000-4000-8000-000000000002','Piloto B',
  '{"people":[{"code":"OM-1","date":"2026-12-08","history":[]}],"workshops":[]}');
insert into public.municipal_members(user_id,office_id,role) values
 ('aaaaaaaa-0000-4000-8000-000000000001','bbbbbbbb-0000-4000-8000-000000000001','staff'),
 ('aaaaaaaa-0000-4000-8000-000000000002','bbbbbbbb-0000-4000-8000-000000000001','director'),
 ('aaaaaaaa-0000-4000-8000-000000000003','bbbbbbbb-0000-4000-8000-000000000001','supervisor');

set local role service_role;
do $$
declare
  staff uuid := 'aaaaaaaa-0000-4000-8000-000000000001';
  director uuid := 'aaaaaaaa-0000-4000-8000-000000000002';
  boss uuid := 'aaaaaaaa-0000-4000-8000-000000000003';
  first_user uuid := 'aaaaaaaa-0000-4000-8000-000000000004';
  other_user uuid := 'aaaaaaaa-0000-4000-8000-000000000005';
  a uuid := 'bbbbbbbb-0000-4000-8000-000000000001';
  b uuid := 'bbbbbbbb-0000-4000-8000-000000000002';
  h text := repeat('a',64);
  h2 text := repeat('b',64);
  h3 text := repeat('c',64);
  link uuid;
  notice jsonb := '{"id":"signal-1","day":"2026-12-07","kind":"help","target":"task-1","label":"Ayuda"}';
  original jsonb;
  actor text;
begin
  foreach actor in array array['authenticated','anon'] loop
    if has_table_privilege(actor,'public.municipal_portal_links','select,insert,update,delete')
      or has_function_privilege(actor,'public.manage_municipal_link(uuid,uuid,text,text,text)','execute')
      or has_function_privilege(actor,'public.claim_municipal_link(uuid,text)','execute')
      or has_function_privilege(actor,'public.append_municipal_portal_update(uuid,uuid,integer,jsonb)','execute')
      then raise exception 'public portal permissions: %',actor; end if;
  end loop;
  if not (select relrowsecurity from pg_class where oid = 'public.municipal_portal_links'::regclass)
    then raise exception 'RLS disabled'; end if;
  if public.manage_municipal_link(director,a,'OM-1','issue',h) <> 'error'
    or public.manage_municipal_link(staff,b,'OM-1','issue',h) <> 'error'
    or public.manage_municipal_link(staff,a,'OM-3','issue',h) <> 'error'
    or public.manage_municipal_link(staff,a,'OM-9','issue',h) <> 'error'
    or public.manage_municipal_link(staff,a,'OM-1','issue','plaintext') <> 'error'
    then raise exception 'invalid invitation'; end if;
  if public.manage_municipal_link(staff,a,'OM-1','issue',h) <> 'pending' then raise exception 'issue'; end if;
  if not exists (select 1 from public.municipal_portal_links where token_hash = h
      and expires_at between clock_timestamp() + interval '14 minutes' and clock_timestamp() + interval '15 minutes')
    then raise exception 'expiry window'; end if;
  if public.manage_municipal_link(boss,a,'OM-1','issue',h2) <> 'pending' then raise exception 'rotate'; end if;
  if public.claim_municipal_link(first_user,h) then raise exception 'old invitation'; end if;
  update public.municipal_portal_links set expires_at = clock_timestamp() - interval '1 second' where token_hash = h2;
  if public.claim_municipal_link(first_user,h2) or public.manage_municipal_link(staff,a,'OM-1','status',null) <> 'none'
    then raise exception 'expired invitation'; end if;
  if public.manage_municipal_link(staff,a,'OM-1','issue',h) <> 'pending' then raise exception 'renew'; end if;
  if not public.claim_municipal_link(first_user,h) then raise exception 'claim'; end if;
  select id into strict link from public.municipal_portal_links
    where user_id = first_user and token_hash is null and expires_at is null;
  if public.claim_municipal_link(other_user,h) or public.manage_municipal_link(staff,a,'OM-1','status',null) <> 'linked'
    or public.manage_municipal_link(staff,a,'OM-1','issue',h2) <> 'error'
    then raise exception 'replay or overwrite'; end if;
  if public.manage_municipal_link(staff,a,'OM-2','issue',h3) <> 'pending' then raise exception 'second case'; end if;
  if public.claim_municipal_link(first_user,h3) then raise exception 'double claim'; end if;
  if not public.claim_municipal_link(other_user,h3) then raise exception 'lost invitation'; end if;

  select records into original from public.municipal_offices where id = a;
  if public.append_municipal_portal_update(other_user,link,0,notice)
    or public.append_municipal_portal_update(first_user,link,0,notice || '{"reviewed":"2026-12-07"}')
    or public.append_municipal_portal_update(first_user,link,0,notice || '{"kind":"hired"}')
    then raise exception 'forged signal'; end if;
  if not public.append_municipal_portal_update(first_user,link,0,notice) then raise exception 'signal'; end if;
  if public.append_municipal_portal_update(first_user,link,0,notice || '{"id":"two","kind":"completed"}')
    or public.append_municipal_portal_update(first_user,link,1,notice || '{"id":"two"}')
    or public.append_municipal_portal_update(first_user,link,1,notice || '{"kind":"completed"}')
    then raise exception 'stale or repeated signal'; end if;
  if not exists (select 1 from public.municipal_offices where id = a and revision = 1
      and records = jsonb_set(original,'{people,0,portalUpdates}',jsonb_build_array(notice)))
    then raise exception 'wrong scope or revision'; end if;
  if public.manage_municipal_link(boss,a,'OM-1','revoke',null) <> 'none' then raise exception 'revoke'; end if;
  if public.append_municipal_portal_update(first_user,link,1,notice || '{"id":"two","kind":"completed"}')
    then raise exception 'revoked write'; end if;
  if public.manage_municipal_link(staff,a,'OM-1','issue',h2) <> 'pending' then raise exception 'new invitation'; end if;
  update public.municipal_offices set records = jsonb_set(jsonb_set(records,
    '{people,0,history}','[{"next":""}]'),'{people,1,history}','[{"next":""}]'), revision = 2 where id = a;
  select id into strict link from public.municipal_portal_links where user_id = other_user;
  if public.claim_municipal_link(first_user,h2) or public.append_municipal_portal_update(other_user,link,2,notice)
    then raise exception 'closed case'; end if;
end $$;
rollback;
