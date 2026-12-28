-- ============================================================================
-- Staff access approvers test (0259). TESTING ONLY: writes, then rolls back.
--
-- 1. A Partner (can manage members, can NOT approve staff access) is not told
--    about a request, can't see it, can't grant/deny it, can't change the
--    emergency switch.
-- 2. A Managing Partner (has support_access.approve) is told, sees it, grants.
-- 3. Firm turns emergency access off → staff emergency refused; on → allowed.
-- 4. staff_access_approvers lists the MP, not the Partner.
-- ============================================================================
begin;

do $$
declare
  v_staff uuid;
  v_org uuid;
  v_member uuid;
  v_partner_role uuid;
  v_mp_role uuid;
  s public.support_sessions;
  n bigint;
  ok boolean;
  results jsonb := '{}'::jsonb;
  failures int := 0;
begin
  select id into v_staff from public.profiles
   where is_platform_admin and coalesce(platform_role, 'admin') in ('owner', 'admin') limit 1;
  select organization_id into v_org from public.matters group by organization_id order by count(*) desc limit 1;
  select user_id into v_member from public.memberships
   where organization_id = v_org and status = 'active' and not is_owner and user_id <> v_staff limit 1;
  select id into v_partner_role from public.roles where key = 'partner' and organization_id is null;
  select id into v_mp_role from public.roles where key = 'managing_partner' and organization_id is null;
  if v_staff is null or v_org is null or v_member is null then
    raise exception 'RESULTS:%', jsonb_build_object('error', 'need a platform admin and a firm with a non-owner member');
  end if;
  update public.support_sessions set status = 'ended', ended_at = now()
   where admin_id = v_staff and status in ('active', 'pending');

  -- 1. Member is a Partner.
  update public.memberships set role_id = v_partner_role where organization_id = v_org and user_id = v_member;

  perform set_config('request.jwt.claims', json_build_object('sub', v_staff, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  s := public.request_support_session(v_org, 'Test: approvers check');
  perform set_config('role', 'postgres', true);

  select count(*) into n from public.notifications where entity_id = s.id and user_id = v_member;
  results := results || jsonb_build_object('1_partner_not_notified', n = 0); if n <> 0 then failures := failures + 1; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', v_member, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  select count(*) into n from public.support_sessions where id = s.id;
  results := results || jsonb_build_object('1_partner_cannot_see', n = 0); if n <> 0 then failures := failures + 1; end if;
  begin
    perform public.grant_support_session(s.id, 30); ok := false;
  exception when others then ok := true; end;
  results := results || jsonb_build_object('1_partner_cannot_grant', ok); if not ok then failures := failures + 1; end if;
  begin
    perform public.deny_support_session(s.id); ok := false;
  exception when others then ok := true; end;
  results := results || jsonb_build_object('1_partner_cannot_deny', ok); if not ok then failures := failures + 1; end if;
  begin
    perform public.set_emergency_access(v_org, false); ok := false;
  exception when others then ok := true; end;
  results := results || jsonb_build_object('1_partner_cannot_switch', ok); if not ok then failures := failures + 1; end if;
  perform set_config('role', 'postgres', true);

  -- 2. Member becomes Managing Partner.
  update public.memberships set role_id = v_mp_role where organization_id = v_org and user_id = v_member;
  perform set_config('request.jwt.claims', json_build_object('sub', v_member, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  select count(*) into n from public.support_sessions where id = s.id;
  results := results || jsonb_build_object('2_mp_sees', n = 1); if n <> 1 then failures := failures + 1; end if;
  select count(*) into n from public.staff_access_approvers(v_org) a where a.user_id = v_member;
  results := results || jsonb_build_object('4_mp_listed', n = 1); if n <> 1 then failures := failures + 1; end if;
  s := public.grant_support_session(s.id, 30);
  results := results || jsonb_build_object('2_mp_granted', s.status = 'active'); if s.status <> 'active' then failures := failures + 1; end if;
  perform public.end_support_session(s.id);

  -- 3. Emergency switch.
  perform public.set_emergency_access(v_org, false);
  perform set_config('request.jwt.claims', json_build_object('sub', v_staff, 'role', 'authenticated')::text, true);
  begin
    perform public.emergency_support_session(v_org, 'Test: emergency while switched off by the firm'); ok := false;
  exception when others then ok := true; end;
  results := results || jsonb_build_object('3_emergency_refused_when_off', ok); if not ok then failures := failures + 1; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', v_member, 'role', 'authenticated')::text, true);
  perform public.set_emergency_access(v_org, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_staff, 'role', 'authenticated')::text, true);
  s := public.emergency_support_session(v_org, 'Test: emergency allowed again by the firm');
  results := results || jsonb_build_object('3_emergency_ok_when_on', s.status = 'active'); if s.status <> 'active' then failures := failures + 1; end if;
  perform set_config('role', 'postgres', true);

  select count(*) into n from public.audit_logs where organization_id = v_org and action in ('support.emergency_allowed', 'support.emergency_blocked') and created_at > now() - interval '1 minute';
  results := results || jsonb_build_object('3_switch_audited', n = 2); if n <> 2 then failures := failures + 1; end if;

  -- 4. Partner not listed (put the member back as Partner and check as staff).
  update public.memberships set role_id = v_partner_role where organization_id = v_org and user_id = v_member;
  perform set_config('role', 'authenticated', true);
  select count(*) into n from public.staff_access_approvers(v_org) a where a.user_id = v_member;
  results := results || jsonb_build_object('4_partner_not_listed', n = 0); if n <> 0 then failures := failures + 1; end if;
  perform set_config('role', 'postgres', true);

  raise exception 'RESULTS:%', results || jsonb_build_object('failures', failures);
end;
$$;

rollback;
