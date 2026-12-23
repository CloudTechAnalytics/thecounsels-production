-- Recording payments from the Platform Console + the "active, no payment"
-- flag (0248). TESTING ONLY — rolled back by the final raise. Run:
--   npx -y supabase@latest db query --remote=<testing ref> --yes -f supabase/tests/record_payment_console.sql
-- Expect "RESULTS: ... failures=0".
do $$
declare
  v_admin uuid := (select id from public.profiles where is_platform_admin and coalesce(platform_role, 'admin') in ('owner', 'admin') limit 1);
  v_fin uuid := (select id from public.profiles where not coalesce(is_platform_admin, false) order by created_at limit 1);
  v_user uuid := (select id from public.profiles where not coalesce(is_platform_admin, false) order by created_at desc limit 1);
  v_org uuid := (select organization_id from public.subscriptions limit 1);
  v_firm uuid; v_lead uuid; v_partner uuid; v_pay uuid;
  r jsonb; v_n int; v_sum numeric;
  log text := ''; fails int := 0;
begin
  delete from public.subscription_payments where organization_id = v_org;
  delete from growth.referrals where lead_id in (select id from growth.leads where organization_id = v_org);
  update public.subscriptions set status = 'active', billing_cycle = 'monthly' where organization_id = v_org;
  update public.profiles set is_platform_admin = true, platform_role = 'finance' where id = v_fin;

  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  insert into growth.firms (name) values ('Zz Console Pay Firm') returning id into v_firm;
  insert into growth.leads (firm_id, organization_id) values (v_firm, v_org) returning id into v_lead;
  insert into growth.partners (full_name, email, status) values ('Console Tester', 'console.tester@example.invalid', 'active')
    returning id into v_partner;
  insert into growth.referrals (partner_id, lead_id, registered_at) values (v_partner, v_lead, now() - interval '20 days');
  update growth.referrals set status = 'accepted' where lead_id = v_lead;

  -- 1. active + referred + nothing paid → flagged
  select count(*) into v_n from growth.unpaid_active_referrals() u where u.organization_id = v_org;
  if v_n <> 1 then fails := fails + 1; log := log || ' flag=' || v_n; else log := log || ' flag=ok'; end if;

  -- 2. context before paying: first-year rate, no payments
  r := growth.payment_context(v_org);
  if (r->'referral'->>'rate')::numeric <> 20 or jsonb_array_length(r->'recent') <> 0
     or r->'referral'->>'partner_name' <> 'Console Tester' then
    fails := fails + 1; log := log || ' ctx=' || left(r::text, 200);
  else log := log || ' ctx=ok'; end if;
  reset role;

  -- 3. Finance staff can record a payment and read the context
  perform set_config('request.jwt.claims', json_build_object('sub', v_fin, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  begin
    v_pay := growth.record_payment(v_org, 50000, now() - interval '1 day', 'ngn', 'Bank transfer');
    log := log || ' fin_record=ok';
  exception when others then fails := fails + 1; log := log || ' fin_record=' || sqlerrm; end;
  begin
    r := growth.payment_context(v_org);
    if jsonb_array_length(r->'recent') <> 1 then fails := fails + 1; log := log || ' fin_ctx=' || left(r::text, 120);
    else log := log || ' fin_ctx=ok'; end if;
  exception when others then fails := fails + 1; log := log || ' fin_ctx=' || sqlerrm; end;
  begin
    perform growth.unpaid_active_referrals();
    fails := fails + 1; log := log || ' fin_flag=ALLOWED';
  exception when others then log := log || ' fin_flag=blocked'; end;
  begin
    perform growth.record_payment(v_org, 100, now() + interval '3 days', 'NGN', null);
    fails := fails + 1; log := log || ' future=ALLOWED';
  exception when others then log := log || ' future=blocked'; end;
  begin
    perform growth.record_payment(v_org, 0, now(), 'NGN', null);
    fails := fails + 1; log := log || ' zero=ALLOWED';
  exception when others then log := log || ' zero=blocked'; end;
  reset role;

  if (select currency from public.subscription_payments where id = v_pay) <> 'NGN' then
    fails := fails + 1; log := log || ' upper=FAIL'; else log := log || ' upper=ok'; end if;

  -- 4. the payment earns commission and clears the flag
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  select coalesce(sum(l.commission), 0) into v_sum from growth.commission_lines(v_partner) l;
  if v_sum <> 10000 then fails := fails + 1; log := log || ' earned=' || v_sum; else log := log || ' earned=ok'; end if;
  select count(*) into v_n from growth.unpaid_active_referrals() u where u.organization_id = v_org;
  if v_n <> 0 then fails := fails + 1; log := log || ' cleared=' || v_n; else log := log || ' cleared=ok'; end if;
  reset role;

  -- 5. after the first year the preview shows the ongoing rate
  delete from public.subscription_payments where organization_id = v_org;
  update growth.referrals set registered_at = now() - interval '15 months', acknowledged_at = now() - interval '15 months' where lead_id = v_lead;
  insert into public.subscription_payments (organization_id, amount, paid_at, source) values (v_org, 50000, now() - interval '14 months', 'recorded');
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  r := growth.payment_context(v_org);
  if (r->'referral'->>'rate')::numeric <> 12 then fails := fails + 1; log := log || ' ongoing=' || coalesce(r->'referral'->>'rate', 'null');
  else log := log || ' ongoing=ok'; end if;
  -- 14 months since the last payment on a monthly plan → flagged again
  select count(*) into v_n from growth.unpaid_active_referrals() u where u.organization_id = v_org;
  if v_n <> 1 then fails := fails + 1; log := log || ' reflag=' || v_n; else log := log || ' reflag=ok'; end if;
  reset role;

  -- 6. firm users can do none of it
  perform set_config('request.jwt.claims', json_build_object('sub', v_user, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  begin
    perform growth.record_payment(v_org, 100, now(), 'NGN', null);
    fails := fails + 1; log := log || ' user_record=ALLOWED';
  exception when others then log := log || ' user_record=blocked'; end;
  begin
    perform growth.payment_context(v_org);
    fails := fails + 1; log := log || ' user_ctx=ALLOWED';
  exception when others then log := log || ' user_ctx=blocked'; end;
  reset role;
  if has_function_privilege('anon', 'growth.record_payment(uuid, numeric, timestamptz, text, text)', 'execute') then
    fails := fails + 1; log := log || ' anon=OPEN'; else log := log || ' anon=ok'; end if;

  raise exception 'RESULTS:% failures=%', log, fails;
end $$;
