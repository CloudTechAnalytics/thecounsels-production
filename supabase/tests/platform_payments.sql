-- Platform Console payments page (0249). TESTING ONLY — rolled back by the
-- final raise. Expect "RESULTS: ... failures=0".
do $$
declare
  v_admin uuid := (select id from public.profiles where is_platform_admin and coalesce(platform_role, 'admin') in ('owner', 'admin') limit 1);
  v_fin uuid := (select id from public.profiles where not coalesce(is_platform_admin, false) order by created_at limit 1);
  v_user uuid := (select id from public.profiles where not coalesce(is_platform_admin, false) order by created_at desc limit 1);
  v_org uuid := (select organization_id from public.subscriptions limit 1);
  v_rec uuid; v_ps uuid; v_n int;
  log text := ''; fails int := 0;
begin
  delete from public.subscription_payments where organization_id = v_org;
  update public.profiles set is_platform_admin = true, platform_role = 'finance' where id = v_fin;
  insert into public.subscription_payments (organization_id, amount, paid_at, source, note) values (v_org, 50000, now() - interval '2 days', 'recorded', 'test transfer') returning id into v_rec;
  insert into public.subscription_payments (organization_id, amount, paid_at, source, reference) values (v_org, 15000, now() - interval '1 day', 'paystack', 'ps_test_ref') returning id into v_ps;

  -- 1. Finance sees the list but can't delete
  perform set_config('request.jwt.claims', json_build_object('sub', v_fin, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  select count(*) into v_n from public.platform_payments() p where p.organization_id = v_org;
  if v_n <> 2 then fails := fails + 1; log := log || ' fin_list=' || v_n; else log := log || ' fin_list=ok'; end if;
  begin
    perform growth.delete_payment(v_rec, 'x');
    fails := fails + 1; log := log || ' fin_delete=ALLOWED';
  exception when others then log := log || ' fin_delete=blocked'; end;
  reset role;

  -- 2. Admin deletes a recorded payment (audited); Paystack refused
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  perform growth.delete_payment(v_rec, 'They did not pay');
  begin
    perform growth.delete_payment(v_ps, null);
    fails := fails + 1; log := log || ' paystack=DELETED';
  exception when others then log := log || ' paystack=kept'; end;
  reset role;
  if exists (select 1 from public.subscription_payments where id = v_rec) then fails := fails + 1; log := log || ' delete=FAIL'; else log := log || ' delete=ok'; end if;
  select count(*) into v_n from public.audit_logs where entity_id = v_rec and action = 'payment.deleted' and metadata->>'reason' = 'They did not pay';
  if v_n <> 1 then fails := fails + 1; log := log || ' audit=' || v_n; else log := log || ' audit=ok'; end if;

  -- 3. Firm users: nothing
  perform set_config('request.jwt.claims', json_build_object('sub', v_user, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  begin
    perform public.platform_payments();
    fails := fails + 1; log := log || ' user_list=ALLOWED';
  exception when others then log := log || ' user_list=blocked'; end;
  begin
    perform growth.delete_payment(v_ps, null);
    fails := fails + 1; log := log || ' user_delete=ALLOWED';
  exception when others then log := log || ' user_delete=blocked'; end;
  reset role;

  raise exception 'RESULTS:% failures=%', log, fails;
end $$;
