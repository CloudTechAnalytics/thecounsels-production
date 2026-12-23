-- Platform sidebar "new" numbers (0250). TESTING ONLY — rolled back by the
-- final raise. Expect "RESULTS: ... failures=0".
do $$
declare
  v_admin uuid := (select id from public.profiles where is_platform_admin and coalesce(platform_role, 'admin') in ('owner', 'admin') limit 1);
  v_sales uuid := (select id from public.profiles where not coalesce(is_platform_admin, false) order by created_at limit 1);
  v_user uuid := (select id from public.profiles where not coalesce(is_platform_admin, false) order by created_at desc limit 1);
  v_org uuid := (select organization_id from public.subscriptions limit 1);
  v_firm uuid; c jsonb; log text := ''; fails int := 0;
begin
  update public.profiles set is_platform_admin = true, platform_role = 'sales' where id = v_sales;
  delete from public.platform_nav_seen where user_id in (v_admin, v_sales);

  -- 1. First check: starts from now, so nothing to show
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  c := public.platform_nav_counts();
  reset role;
  if c <> '{}'::jsonb then fails := fails + 1; log := log || ' first=' || c; else log := log || ' first=empty'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', v_sales, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  perform public.platform_nav_counts();
  reset role;

  -- Pretend both last looked an hour ago; the sales person adds a lead, someone else a payment
  update public.platform_nav_seen set seen_at = now() - interval '1 hour' where user_id in (v_admin, v_sales);
  insert into growth.firms (name, created_by) values ('Nav Test Firm LLP', v_sales) returning id into v_firm;
  insert into growth.leads (firm_id, created_by) values (v_firm, v_sales);
  insert into public.subscription_payments (organization_id, amount, paid_at, source, created_by) values (v_org, 100, now(), 'recorded', v_admin);

  -- 2. Admin sees the sales person's lead; not their own payment
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  c := public.platform_nav_counts();
  if coalesce((c->>'pipeline')::int, 0) < 1 then fails := fails + 1; log := log || ' admin_pipeline=' || c; else log := log || ' admin_pipeline=ok'; end if;
  if c ? 'billing' then fails := fails + 1; log := log || ' own_payment_counted'; else log := log || ' own_payment=skipped'; end if;
  -- 3. Opening the page clears it
  perform public.platform_nav_mark_seen('pipeline');
  c := public.platform_nav_counts();
  if c ? 'pipeline' then fails := fails + 1; log := log || ' clear=FAIL'; else log := log || ' clear=ok'; end if;
  reset role;

  -- 4. Sales: own lead not counted; no billing/partners keys at all
  perform set_config('request.jwt.claims', json_build_object('sub', v_sales, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  c := public.platform_nav_counts();
  if c ? 'pipeline' then fails := fails + 1; log := log || ' sales_own_lead=' || c; else log := log || ' sales_own=skipped'; end if;
  if exists (select 1 from public.platform_nav_seen where user_id = v_sales and nav_key in ('billing', 'partners', 'audit')) then
    fails := fails + 1; log := log || ' sales_scope=LEAK';
  else log := log || ' sales_scope=ok'; end if;
  begin
    perform public.platform_nav_mark_seen('nope');
    fails := fails + 1; log := log || ' bad_key=ALLOWED';
  exception when others then log := log || ' bad_key=blocked'; end;
  reset role;

  -- 5. Firm users get nothing
  perform set_config('request.jwt.claims', json_build_object('sub', v_user, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  c := public.platform_nav_counts();
  reset role;
  if c <> '{}'::jsonb then fails := fails + 1; log := log || ' user=' || c; else log := log || ' user=empty'; end if;

  raise exception 'RESULTS:% failures=%', log, fails;
end $$;
