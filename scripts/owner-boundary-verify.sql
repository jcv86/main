-- Functional tests only on test identities in a disposable database.
do $$ begin if current_database()<>'dtc_acl_local' then raise exception 'Disposable DB required'; end if; end $$;
begin;
set local role service_role;
insert into public.a1_profile_insights(id,user_id) values (1,'00000000-0000-4000-8000-000000000001'),(2,'00000000-0000-4000-8000-000000000002');
insert into public.a3_interview_0_progress(id,user_id) values (1,'00000000-0000-4000-8000-000000000001'),(2,'00000000-0000-4000-8000-000000000002');
insert into public.a3_training_module_completions(id,user_id) values (1,'00000000-0000-4000-8000-000000000001'),(2,'00000000-0000-4000-8000-000000000002');
insert into public.canon_generated_routes(id,user_id) values (1,'00000000-0000-4000-8000-000000000001'),(2,'00000000-0000-4000-8000-000000000002');
insert into public.user_roles_extended(id,user_id) values (1,'00000000-0000-4000-8000-000000000001'),(2,'00000000-0000-4000-8000-000000000002');
reset role;
set local role authenticated;
set local test.fixture_owner='00000000-0000-4000-8000-000000000001';
do $$ declare n integer; t text; begin
  foreach t in array array['a1_profile_insights','a3_interview_0_progress','a3_training_module_completions','canon_generated_routes','user_roles_extended'] loop
    execute format('select count(*) from public.%I',t) into n;
    if n<>1 then raise exception 'Expected one visible record in %',t; end if;
    execute format('select count(*) from public.%I where user_id=auth.uid()',t) into n;
    if n<>1 then raise exception 'Wrong owner in %',t; end if;
  end loop;
  insert into public.a3_interview_0_progress values (30,auth.uid());
  update public.a3_interview_0_progress set id=40 where id=30;
  if not found then raise exception 'Own draft edit was not persisted'; end if;
end $$;
set local test.fixture_owner='00000000-0000-4000-8000-000000000002';
do $$ declare n integer; t text; begin
  foreach t in array array['a1_profile_insights','a3_interview_0_progress','a3_training_module_completions','canon_generated_routes','user_roles_extended'] loop
    execute format('select count(*) from public.%I',t) into n;
    if n<>1 then raise exception 'Expected one visible record in %',t; end if;
    execute format('select count(*) from public.%I where user_id=auth.uid()',t) into n;
    if n<>1 then raise exception 'Wrong owner in %',t; end if;
  end loop;
  insert into public.a3_interview_0_progress values (31,auth.uid());
  update public.a3_interview_0_progress set id=41 where id=31;
  if not found then raise exception 'Own draft edit was not persisted'; end if;
end $$;
rollback;
