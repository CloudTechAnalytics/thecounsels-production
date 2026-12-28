-- ============================================================================
-- Staff access test — READ side. Safe on production: it only counts.
--
-- Since 0255 platform staff (owners/admins of the CloudTech console) must see
-- NO firm data unless the firm granted them a support session (or they opened
-- an emergency one). For every platform admin, sign in as them and count, in
-- every firm table, rows belonging to a firm they have no live session for.
-- Every count must be 0 — except the console's own account tables listed in
-- `console_tables` (firm name, plan, member list, support conversations…).
--
-- Run:  supabase db query -f supabase/tests/staff_access_read.sql
-- Result is raised as  RESULTS:{...}  (ok + any violations).
-- ============================================================================
start transaction read only;

do $$
declare
  u record;
  t text;
  n bigint;
  v_orgs uuid[];
  tables text[];
  violations jsonb := '[]'::jsonb;
  checks int := 0;
  tested int := 0;
  -- Account / console tables staff are meant to read without a session.
  console_tables text[] := array[
    'organizations', 'subscriptions', 'memberships', 'organization_feature_overrides',
    'support_tickets', 'support_sessions', 'subscription_requests', 'subscription_payments',
    'transfer_requests', 'pricing_signals', 'client_error_logs', 'notification_log_platform'
  ];
  child_checks text[][] := array[
    array['survey_questions',    'select s.organization_id from public.survey_questions x join public.surveys s on s.id = x.survey_id'],
    array['survey_responses',    'select s.organization_id from public.survey_responses x join public.surveys s on s.id = x.survey_id'],
    array['survey_answers',      'select s.organization_id from public.survey_answers x join public.survey_responses r on r.id = x.response_id join public.surveys s on s.id = r.survey_id'],
    array['appraisal_scores',    'select a.organization_id from public.appraisal_scores x join public.appraisals a on a.id = x.appraisal_id'],
    array['appraisal_goals',     'select a.organization_id from public.appraisal_goals x join public.appraisals a on a.id = x.appraisal_id'],
    array['appraisal_inputs',    'select a.organization_id from public.appraisal_inputs x join public.appraisals a on a.id = x.appraisal_id'],
    array['channel_reads',       'select c.organization_id from public.channel_reads x join public.channels c on c.id = x.channel_id'],
    array['invitation_branches', 'select i.organization_id from public.invitation_branches x join public.invitations i on i.id = x.invitation_id']
  ];
  c text[];
begin
  select array_agg(c.table_name::text order by c.table_name) into tables
  from information_schema.columns c
  join pg_class k on k.relname = c.table_name and k.relnamespace = 'public'::regnamespace and k.relkind = 'r'
  where c.table_schema = 'public' and c.column_name = 'organization_id'
    and c.table_name <> all (console_tables);

  for u in
    select p.id as user_id,
           array(select s.organization_id from public.support_sessions s
                  where s.admin_id = p.id and s.status = 'active' and s.ended_at is null and s.expires_at > now()) as session_orgs
      from public.profiles p
     where p.is_platform_admin and coalesce(p.platform_role, 'admin') in ('owner', 'admin')
  loop
    tested := tested + 1;
    -- Firms this person may legitimately see: their own memberships + live sessions.
    v_orgs := u.session_orgs || array(select m.organization_id from public.memberships m where m.user_id = u.user_id and m.status = 'active');
    perform set_config('request.jwt.claims', json_build_object('sub', u.user_id, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);

    foreach t in array tables loop
      checks := checks + 1;
      begin
        if t = 'audit_logs' then
          -- The console's own platform actions are fine; firm activity is not.
          select count(*) into n from public.audit_logs
           where organization_id is not null and not is_platform_action and not (organization_id = any (v_orgs));
        elsif t = 'notifications' then
          -- Staff's OWN notices (e.g. "your access request was granted") are fine.
          select count(*) into n from public.notifications
           where organization_id is not null and not (organization_id = any (v_orgs)) and user_id <> u.user_id;
        else
          execute format('select count(*) from public.%I where organization_id is not null and not (organization_id = any ($1))', t) into n using v_orgs;
        end if;
        if n > 0 then violations := violations || jsonb_build_object('user', u.user_id, 'table', t, 'rows', n); end if;
      exception when insufficient_privilege then null;
      end;
    end loop;

    foreach c slice 1 in array child_checks loop
      checks := checks + 1;
      begin
        execute format('select count(*) from (%s) q where not (q.organization_id = any ($1))', c[2]) into n using v_orgs;
        if n > 0 then violations := violations || jsonb_build_object('user', u.user_id, 'table', c[1], 'rows', n); end if;
      exception when insufficient_privilege then null;
      end;
    end loop;

    -- Matters through the main access function, and stored files.
    checks := checks + 2;
    select count(*) into n from public.my_accessible_matter_ids() x
      join public.matters m on m.id = x where not (m.organization_id = any (v_orgs));
    if n > 0 then violations := violations || jsonb_build_object('user', u.user_id, 'table', 'my_accessible_matter_ids', 'rows', n); end if;
    begin
      select count(*) into n from storage.objects o
      where split_part(o.name, '/', 1) ~ '^[0-9a-f-]{36}$'
        and exists (select 1 from public.organizations x where x.id::text = split_part(o.name, '/', 1))
        and not (split_part(o.name, '/', 1)::uuid = any (v_orgs));
      if n > 0 then violations := violations || jsonb_build_object('user', u.user_id, 'table', 'storage.objects', 'rows', n); end if;
    exception when insufficient_privilege then null;
    end;

    perform set_config('role', 'postgres', true);
  end loop;

  raise exception 'RESULTS:%', jsonb_build_object(
    'ok', jsonb_array_length(violations) = 0,
    'staff_tested', tested, 'firms', (select count(*) from public.organizations),
    'checks_run', checks, 'violations', violations);
end $$;

rollback;
