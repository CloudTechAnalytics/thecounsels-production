-- ============================================================================
-- Live updates test (0260). Writes then rolls back — run on TESTING.
-- 1. Updating 3 matters in one transaction sends ONE signal to org:<firm>,
--    carrying only {table, op} (no row data).
-- 2. A member may join org:<their firm>, not another firm's; staff with no
--    session may not join a firm's channel but may join `platform`.
-- 3. A console table (subscriptions) signals both org:<firm> and platform.
-- ============================================================================
begin;
do $$
declare
  v_org uuid; v_other uuid; v_member uuid; v_staff uuid;
  n bigint; p jsonb; ok boolean;
  results jsonb := '{}'::jsonb; failures int := 0;
  t0 timestamptz := clock_timestamp();
begin
  select organization_id into v_org from public.matters group by 1 order by count(*) desc limit 1;
  select id into v_other from public.organizations where id <> v_org and deleted_at is null limit 1;
  select user_id into v_member from public.memberships where organization_id = v_org and status = 'active'
     and user_id not in (select id from public.profiles where is_platform_admin) limit 1;
  select id into v_staff from public.profiles where is_platform_admin
     and not exists (select 1 from public.support_sessions s where s.admin_id = profiles.id and s.status = 'active' and s.ended_at is null and s.expires_at > now())
     and not exists (select 1 from public.memberships m where m.user_id = profiles.id and m.organization_id = v_org)
   limit 1;

  update public.matters set updated_at = updated_at where id in (select id from public.matters where organization_id = v_org limit 3);
  select count(*), max(payload::text)::jsonb into n, p from realtime.messages
   where topic = 'org:' || v_org and inserted_at >= t0 - interval '1 second' and payload ->> 'table' = 'matters';
  results := results || jsonb_build_object('1_one_signal', n, '1_payload_keys', (select jsonb_agg(k) from jsonb_object_keys(p) k));
  if n <> 1 then failures := failures + 1; end if;
  -- realtime.send adds its own message id; anything else would be row data.
  if exists (select 1 from jsonb_object_keys(p) k where k not in ('id', 'op', 'table')) then failures := failures + 1; end if;
  if (p ->> 'id') in (select id::text from public.matters) then failures := failures + 1; end if;

  update public.subscriptions set updated_at = updated_at where organization_id = v_org;
  select count(*) into n from realtime.messages where inserted_at >= t0 - interval '1 second' and payload ->> 'table' = 'subscriptions'
     and topic in ('org:' || v_org, 'platform');
  results := results || jsonb_build_object('3_console_two_signals', n); if n <> 2 then failures := failures + 1; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', v_member, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  ok := public.realtime_topic_allowed('org:' || v_org);
  results := results || jsonb_build_object('2_member_own_firm', ok); if not ok then failures := failures + 1; end if;
  ok := public.realtime_topic_allowed('org:' || v_other);
  results := results || jsonb_build_object('2_member_other_firm_refused', not ok); if ok then failures := failures + 1; end if;
  ok := public.realtime_topic_allowed('platform');
  results := results || jsonb_build_object('2_member_platform_refused', not ok); if ok then failures := failures + 1; end if;
  ok := public.realtime_topic_allowed('org:not-a-uuid');
  results := results || jsonb_build_object('2_bad_topic_refused', not ok); if ok then failures := failures + 1; end if;

  if v_staff is not null then
    perform set_config('request.jwt.claims', json_build_object('sub', v_staff, 'role', 'authenticated')::text, true);
    ok := public.realtime_topic_allowed('org:' || v_org);
    results := results || jsonb_build_object('2_staff_no_session_refused', not ok); if ok then failures := failures + 1; end if;
    ok := public.realtime_topic_allowed('platform');
    results := results || jsonb_build_object('2_staff_platform_ok', ok); if not ok then failures := failures + 1; end if;
  end if;
  perform set_config('role', 'postgres', true);

  raise exception 'RESULTS:%', results || jsonb_build_object('failures', failures);
end;
$$;
rollback;
