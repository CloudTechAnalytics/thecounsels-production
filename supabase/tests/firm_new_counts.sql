-- ============================================================================
-- Firm "new since you last looked" numbers (0261). TESTING ONLY: rolls back.
-- 1. First check starts from now (no old backlog).
-- 2. A colleague's expense counts for me; my own doesn't.
-- 3. Opening the tab (mark seen) clears it.
-- 4. Someone in another firm gets nothing.
-- ============================================================================
begin;
do $$
declare
  v_org uuid; v_me uuid; v_other uuid; v_outsider uuid; v_outsider_org uuid;
  r jsonb; results jsonb := '{}'::jsonb; failures int := 0; v_matter uuid;
begin
  select organization_id into v_org from public.expenses group by 1 order by count(*) desc limit 1;
  select m.user_id into v_me from public.memberships m join public.roles ro on ro.id = m.role_id
   where m.organization_id = v_org and m.status = 'active' and ro.key in ('finance', 'managing_partner') limit 1;
  select user_id into v_other from public.memberships where organization_id = v_org and status = 'active' and user_id <> v_me limit 1;
  select organization_id, user_id into v_outsider_org, v_outsider from public.memberships where organization_id <> v_org and status = 'active' limit 1;
  select id into v_matter from public.matters where organization_id = v_org limit 1;
  if v_me is null or v_other is null then
    raise exception 'RESULTS:%', jsonb_build_object('error', 'need a firm with a finance/MP member and a colleague');
  end if;

  perform set_config('request.jwt.claims', json_build_object('sub', v_me, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  r := public.firm_nav_counts(v_org);
  results := results || jsonb_build_object('1_first_check_empty', r = '{}'::jsonb); if r <> '{}'::jsonb then failures := failures + 1; end if;
  perform set_config('role', 'postgres', true);
  update public.firm_nav_seen set seen_at = now() - interval '1 minute' where user_id = v_me and organization_id = v_org;

  -- colleague logs an expense; I log one
  insert into public.expenses (organization_id, matter_id, description, amount, expense_date, created_by, user_id)
  values (v_org, v_matter, 'Test colleague expense', 10, current_date, v_other, v_other);
  insert into public.expenses (organization_id, matter_id, description, amount, expense_date, created_by, user_id)
  values (v_org, v_matter, 'Test my expense', 10, current_date, v_me, v_me);

  perform set_config('role', 'authenticated', true);
  r := public.firm_nav_counts(v_org);
  results := results || jsonb_build_object('2_colleague_counted', coalesce((r ->> 'billing.expenses')::int, 0));
  if coalesce((r ->> 'billing.expenses')::int, 0) <> 1 then failures := failures + 1; end if;

  perform public.firm_nav_mark_seen(v_org, 'billing.expenses');
  r := public.firm_nav_counts(v_org);
  results := results || jsonb_build_object('3_cleared', not (r ? 'billing.expenses')); if r ? 'billing.expenses' then failures := failures + 1; end if;

  if v_outsider is not null then
    perform set_config('request.jwt.claims', json_build_object('sub', v_outsider, 'role', 'authenticated')::text, true);
    r := public.firm_nav_counts(v_org);
    results := results || jsonb_build_object('4_outsider_nothing', r = '{}'::jsonb); if r <> '{}'::jsonb then failures := failures + 1; end if;
    begin
      perform public.firm_nav_mark_seen(v_org, 'billing.expenses');
    exception when others then null; end;
  end if;
  perform set_config('role', 'postgres', true);

  raise exception 'RESULTS:%', results || jsonb_build_object('failures', failures);
end;
$$;
rollback;
