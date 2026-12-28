-- ============================================================================
-- Staff access test — SESSION side (0255). TESTING ONLY: it writes, then rolls
-- everything back.
--
-- 1. Staff with no session: 0 rows in firm A.
-- 2. Staff requests; firm A's owner grants for 2 hours → staff sees firm A's
--    data, still nothing of firm B, and still can't add members / change roles.
-- 3. Session expires → 0 rows again.
-- 4. Emergency: reason too short refused; proper reason → 1 hour, firm admins
--    notified, audit row written; End by the firm owner closes it.
-- 5. Staff can't grant their own request; durations outside 30/120/1440 refused.
-- ============================================================================
begin;

do $$
declare
  v_staff uuid;
  v_org_a uuid;
  v_org_b uuid;
  v_owner uuid;
  s public.support_sessions;
  n bigint;
  ok boolean;
  results jsonb := '{}'::jsonb;
  failures int := 0;

  v_role uuid;
begin
  select id into v_staff from public.profiles
   where is_platform_admin and coalesce(platform_role, 'admin') in ('owner', 'admin') limit 1;
  -- Firm A: the firm with the most matters; B: any other firm with data.
  select organization_id into v_org_a from public.matters group by organization_id order by count(*) desc limit 1;
  select organization_id into v_org_b from public.matters where organization_id <> v_org_a group by organization_id order by count(*) desc limit 1;
  select user_id, role_id into v_owner, v_role from public.memberships where organization_id = v_org_a and is_owner and status = 'active' limit 1;
  if v_staff is null or v_org_a is null or v_owner is null then
    raise exception 'RESULTS:%', jsonb_build_object('error', 'need a platform admin and a firm with matters + owner');
  end if;
  -- Close anything this staff member already holds so the test starts clean.
  update public.support_sessions set status = 'ended', ended_at = now()
   where admin_id = v_staff and status in ('active', 'pending');

  -- helper: act as someone
  -- (set_config inside the block; reset to postgres between steps)

  -- 1. No session.
  perform set_config('request.jwt.claims', json_build_object('sub', v_staff, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  select count(*) into n from public.matters where organization_id = v_org_a;
  results := results || jsonb_build_object('1_no_session_matters_a', n); if n <> 0 then failures := failures + 1; end if;
  select count(*) into n from public.clients where organization_id = v_org_a;
  results := results || jsonb_build_object('1_no_session_clients_a', n); if n <> 0 then failures := failures + 1; end if;

  -- 2. Request.
  s := public.request_support_session(v_org_a, 'Test: checking a report problem');
  perform set_config('role', 'postgres', true);
  select count(*) into n from public.notifications where entity_id = s.id and action = 'support.session_requested';
  results := results || jsonb_build_object('2_request_notified', n); if n < 1 then failures := failures + 1; end if;

  -- 5a. Staff can't grant their own request.
  perform set_config('role', 'authenticated', true);
  ok := false;
  begin perform public.grant_support_session(s.id, 120); exception when others then ok := true; end;
  results := results || jsonb_build_object('5_staff_cannot_self_grant', ok); if not ok then failures := failures + 1; end if;

  -- Owner grants (5b: bad duration refused first).
  perform set_config('request.jwt.claims', json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
  ok := false;
  begin perform public.grant_support_session(s.id, 45); exception when others then ok := true; end;
  results := results || jsonb_build_object('5_bad_duration_refused', ok); if not ok then failures := failures + 1; end if;
  s := public.grant_support_session(s.id, 120);
  results := results || jsonb_build_object('2_granted_minutes', s.duration_minutes,
    '2_expires_in_min', round(extract(epoch from (s.expires_at - now())) / 60));
  if s.duration_minutes <> 120 then failures := failures + 1; end if;

  -- Staff now sees firm A, not firm B.
  perform set_config('request.jwt.claims', json_build_object('sub', v_staff, 'role', 'authenticated')::text, true);
  select count(*) into n from public.matters where organization_id = v_org_a;
  results := results || jsonb_build_object('2_session_matters_a', n); if n = 0 then failures := failures + 1; end if;
  select count(*) into n from public.clients where organization_id = v_org_a;
  results := results || jsonb_build_object('2_session_clients_a', n);
  if v_org_b is not null then
    select count(*) into n from public.matters where organization_id = v_org_b;
    results := results || jsonb_build_object('2_session_matters_b', n); if n <> 0 then failures := failures + 1; end if;
  end if;
  results := results || jsonb_build_object('2_is_org_admin', public.is_org_admin(v_org_a),
    '2_members_manage', public.has_permission(v_org_a, 'members.manage'),
    '2_matters_view', public.has_permission(v_org_a, 'matters.view'));
  if public.is_org_admin(v_org_a) or public.has_permission(v_org_a, 'members.manage') or not public.has_permission(v_org_a, 'matters.view') then
    failures := failures + 1;
  end if;
  -- Can't add themselves to the firm.
  ok := false;
  begin
    insert into public.memberships (organization_id, user_id, role_id, status)
    values (v_org_a, v_staff, v_role, 'active');
    get diagnostics n = row_count;
    if n = 0 then ok := true; end if;
  exception when others then ok := true;
  end;
  results := results || jsonb_build_object('2_cannot_join_firm', ok); if not ok then failures := failures + 1; end if;

  -- 3. Expire it.
  perform set_config('role', 'postgres', true);
  update public.support_sessions set expires_at = now() - interval '1 second' where id = s.id;
  perform set_config('role', 'authenticated', true);
  select count(*) into n from public.matters where organization_id = v_org_a;
  results := results || jsonb_build_object('3_expired_matters_a', n); if n <> 0 then failures := failures + 1; end if;

  -- 4. Emergency.
  ok := false;
  begin perform public.emergency_support_session(v_org_a, 'too short'); exception when others then ok := true; end;
  results := results || jsonb_build_object('4_short_reason_refused', ok); if not ok then failures := failures + 1; end if;
  s := public.emergency_support_session(v_org_a, 'Test: firm reported invoices missing, urgent fix needed');
  results := results || jsonb_build_object('4_emergency', s.emergency, '4_minutes', s.duration_minutes);
  select count(*) into n from public.matters where organization_id = v_org_a;
  results := results || jsonb_build_object('4_emergency_matters_a', n); if n = 0 then failures := failures + 1; end if;
  perform set_config('role', 'postgres', true);
  select count(*) into n from public.notifications where entity_id = s.id and action = 'support.session_emergency';
  results := results || jsonb_build_object('4_emergency_notified', n); if n < 1 then failures := failures + 1; end if;
  select count(*) into n from public.audit_logs where entity_id = s.id and action = 'support.session_emergency';
  results := results || jsonb_build_object('4_emergency_audited', n); if n <> 1 then failures := failures + 1; end if;
  select count(*) into n from public.notification_log where notification_id in
    (select id from public.notifications where entity_id = s.id) and channel = 'EMAIL';
  results := results || jsonb_build_object('4_emails_queued', n);

  -- Firm owner ends it.
  perform set_config('request.jwt.claims', json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  perform public.end_support_session(s.id);
  perform set_config('request.jwt.claims', json_build_object('sub', v_staff, 'role', 'authenticated')::text, true);
  select count(*) into n from public.matters where organization_id = v_org_a;
  results := results || jsonb_build_object('4_after_end_matters_a', n); if n <> 0 then failures := failures + 1; end if;

  perform set_config('role', 'postgres', true);
  raise exception 'RESULTS:%', results || jsonb_build_object('failures', failures);
end $$;

rollback;
