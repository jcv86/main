-- DTC: match the ten personal/system tables' policies to their intended roles.
-- Run transactionally. No data changes; the service role keeps its existing grants.
set local lock_timeout = '3s';
set local statement_timeout = '25s';

revoke all privileges on table
  public.a1_profile_insights,
  public.a3_audio_analysis,
  public.a3_interview_0_progress,
  public.a3_multimodal_coherence,
  public.a3_multimodal_feedback,
  public.a3_multimodal_session_summary,
  public.a3_training_module_completions,
  public.a3_visual_analysis,
  public.canon_generated_routes,
  public.user_roles_extended
from public, anon, authenticated;

-- These named policies were intended for service jobs; do not expose them to clients.
alter policy "Service role puede gestionar insights de El Ritual" on public.a1_profile_insights to service_role;
alter policy "system_can_manage_audio" on public.a3_audio_analysis to service_role;
alter policy "Service role can manage all progress" on public.a3_interview_0_progress to service_role;
alter policy "system_can_manage_coherence" on public.a3_multimodal_coherence to service_role;
alter policy "system_can_manage_feedback" on public.a3_multimodal_feedback to service_role;
alter policy "system_can_manage_summary" on public.a3_multimodal_session_summary to service_role;
alter policy "System can manage training completions" on public.a3_training_module_completions to service_role;
alter policy "system_can_manage_analysis" on public.a3_visual_analysis to service_role;
alter policy "System can manage generated routes" on public.canon_generated_routes to service_role;
alter policy "Service role can manage all roles" on public.user_roles_extended to service_role;

-- Only authenticated account owners can read their individual records.
alter policy "Usuarios ven solo sus insights de El Ritual" on public.a1_profile_insights
  to authenticated using ((select auth.uid()) = user_id);
alter policy "Users can view own interview-0 progress" on public.a3_interview_0_progress
  to authenticated using ((select auth.uid()) = user_id);
alter policy "Users can view own training completions" on public.a3_training_module_completions
  to authenticated using ((select auth.uid()) = user_id);
alter policy "Users can view own generated routes" on public.canon_generated_routes
  to authenticated using ((select auth.uid()) = user_id);
alter policy "Users can view own role" on public.user_roles_extended
  to authenticated using ((select auth.uid()) = user_id);
grant select on table
  public.a1_profile_insights,
  public.a3_interview_0_progress,
  public.a3_training_module_completions,
  public.canon_generated_routes,
  public.user_roles_extended
to authenticated;

-- The interview draft can be created and updated by its owner, never reassigned.
alter policy "Users can insert own interview-0 progress" on public.a3_interview_0_progress
  to authenticated with check ((select auth.uid()) = user_id);
alter policy "Users can update own interview-0 progress" on public.a3_interview_0_progress
  to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
grant insert, update on table public.a3_interview_0_progress to authenticated;

-- Completion records and XP are server-issued. Retain the named legacy policy for
-- replayability, but make it service-only. A user's role is likewise never client-writable.
alter policy "Users can insert own training completions" on public.a3_training_module_completions to service_role;

-- Abort rather than commit if inherited privileges, column grants, a permissive
-- policy, missing RLS, or lost server capabilities make the effective result differ.
do $verify$
declare
  tab text;
  op text;
  obj regclass;
  owner_read boolean;
  expected boolean;
begin
  foreach tab in array array['a1_profile_insights', 'a3_audio_analysis', 'a3_interview_0_progress', 'a3_multimodal_coherence', 'a3_multimodal_feedback', 'a3_multimodal_session_summary', 'a3_training_module_completions', 'a3_visual_analysis', 'canon_generated_routes', 'user_roles_extended'] loop
    obj := format('public.%I', tab)::regclass;
    owner_read := tab = any(array['a1_profile_insights', 'a3_interview_0_progress', 'a3_training_module_completions', 'canon_generated_routes', 'user_roles_extended']);
    if not (select relrowsecurity from pg_class where oid=obj) then raise exception 'RLS missing: %',tab; end if;
    if exists (select 1 from pg_attribute where attrelid=obj and attnum>0 and not attisdropped and attacl is not null) then raise exception 'Review unexpected column grants on %',tab; end if;
    if exists (select 1 from pg_policies where schemaname='public' and tablename=tab and permissive='PERMISSIVE' and roles && array['anon','authenticated','public']::name[] and (cmd='ALL' or qual='true' or with_check='true')) then raise exception 'Unbounded client policy on %',tab; end if;
    foreach op in array array['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER'] loop
      if has_table_privilege('anon',obj,op) then raise exception 'Unexpected anonymous privilege on %',tab; end if;
      expected := (owner_read and op='SELECT') or (tab='a3_interview_0_progress' and op in ('INSERT','UPDATE'));
      if has_table_privilege('authenticated',obj,op) <> expected then raise exception 'Unexpected member privilege on %: %',tab,op; end if;
      if op in ('SELECT','INSERT','UPDATE','DELETE') and not has_table_privilege('service_role',obj,op) then raise exception 'Lost service privilege on %',tab; end if;
    end loop;
  end loop;
end $verify$;
