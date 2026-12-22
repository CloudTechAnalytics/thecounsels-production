-- Partner earnings page + application checks (0247). TESTING ONLY — rolled
-- back by the final raise. Run:
--   npx -y supabase@latest db query --remote=<testing ref> --yes -f supabase/tests/partner_page.sql
-- Expect "RESULTS: ... failures=0".
do $$
declare
  v_admin uuid := (select id from public.profiles where is_platform_admin and coalesce(platform_role, 'admin') in ('owner', 'admin') limit 1);
  v_user uuid := (select id from public.profiles where not coalesce(is_platform_admin, false) limit 1);
  v_org uuid := (select organization_id from public.subscriptions limit 1);
  v_firm uuid; v_lead uuid; v_partner uuid; v_pending uuid; v_old uuid; v_token text; v_ptoken text; v_new text;
  r jsonb; v_n int;
  log text := ''; fails int := 0;
begin
  -- clean ledger for this org inside the transaction
  delete from public.subscription_payments where organization_id = v_org;
  delete from growth.referrals where lead_id in (select id from growth.leads where organization_id = v_org);

  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  insert into growth.firms (name) values ('Zz Page Test Firm') returning id into v_firm;
  insert into growth.leads (firm_id, organization_id) values (v_firm, v_org) returning id into v_lead;
  insert into growth.partners (full_name, email, phone, status) values ('Page Tester', 'page.tester@example.invalid', '+2348000000001', 'active')
    returning id, portal_token into v_partner, v_token;
  insert into growth.referrals (partner_id, lead_id, registered_at) values (v_partner, v_lead, now() - interval '20 days');
  update growth.referrals set status = 'accepted' where lead_id = v_lead;
  reset role;
  insert into public.subscription_payments (organization_id, amount, paid_at, source) values (v_org, 50000, now() - interval '5 days', 'recorded');

  -- 1. token shape
  if length(v_token) < 32 then fails := fails + 1; log := log || ' token=' || length(v_token); else log := log || ' token=ok'; end if;

  -- 2. the page, as the Edge Function (service role)
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  perform set_config('role', 'service_role', true);
  r := growth.portal_dashboard(v_token, 'test-ip');
  if (r->>'ok')::boolean is not true
     or jsonb_array_length(r->'referrals') <> 1
     or jsonb_array_length(r->'lines') <> 1
     or (r->'lines'->0->>'commission')::numeric <> 10000
     or r->'partner'->>'signup_code' is null then
    fails := fails + 1; log := log || ' page=' || left(r::text, 200);
  else log := log || ' page=ok'; end if;
  r := growth.portal_dashboard(upper(v_token), 'test-ip');
  if (r->>'ok')::boolean is not true then fails := fails + 1; log := log || ' page_case=FAIL'; else log := log || ' page_case=ok'; end if;
  r := growth.portal_dashboard('nope', 'test-ip');
  if (r->>'ok')::boolean then fails := fails + 1; log := log || ' bad_token=SHOWN'; else log := log || ' bad_token=ok'; end if;
  reset role;

  -- 3. a pending applicant has no page yet
  insert into growth.partners (full_name, email, phone, status, account_name, bank_name, account_number)
  values ('Applicant Person', 'page.tester@example.invalid', '08000000001', 'pending', 'Someone Else Ventures', 'Test Bank', '0123456789')
  returning id, portal_token into v_pending, v_ptoken;
  perform set_config('role', 'service_role', true);
  r := growth.portal_dashboard(v_ptoken, 'test-ip');
  if (r->>'ok')::boolean then fails := fails + 1; log := log || ' pending_page=SHOWN'; else log := log || ' pending_page=ok'; end if;
  reset role;

  -- 4. checks: same email/phone as an existing partner, bank name mismatch
  insert into growth.partners (full_name, email, status, reject_reason) values ('Old Applicant', 'page.tester@example.invalid', 'rejected', 'Duplicate application')
    returning id into v_old;
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  r := growth.application_checks(v_pending);
  select count(*) into v_n from jsonb_array_elements(r) e where e->>'level' = 'warn' and e->>'text' like 'Applied before and was rejected%';
  if v_n <> 1 then fails := fails + 1; log := log || ' chk_rejected=' || v_n; else log := log || ' chk_rejected=ok'; end if;
  select count(*) into v_n from jsonb_array_elements(r) e where e->>'level' = 'warn' and e->>'text' like 'Same email or phone as another partner: Page Tester%';
  if v_n <> 1 then fails := fails + 1; log := log || ' chk_dup=' || v_n; else log := log || ' chk_dup=ok'; end if;
  select count(*) into v_n from jsonb_array_elements(r) e where e->>'level' = 'warn' and e->>'text' like 'The bank account name%';
  if v_n <> 1 then fails := fails + 1; log := log || ' chk_bank=' || v_n; else log := log || ' chk_bank=ok'; end if;

  -- 5. replacing links replaces the page token
  perform growth.reset_partner_link(v_partner);
  reset role;
  select portal_token into v_new from growth.partners where id = v_partner;
  if v_new = v_token then fails := fails + 1; log := log || ' reset=SAME'; else log := log || ' reset=ok'; end if;

  -- 6. firm users: no checks, no commission, no page function
  perform set_config('request.jwt.claims', json_build_object('sub', v_user, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  begin
    perform growth.application_checks(v_pending);
    fails := fails + 1; log := log || ' user_checks=ALLOWED';
  exception when others then log := log || ' user_checks=blocked'; end;
  begin
    perform growth.commission_lines(null);
    fails := fails + 1; log := log || ' user_lines=ALLOWED';
  exception when others then log := log || ' user_lines=blocked'; end;
  reset role;
  if has_function_privilege('authenticated', 'growth.portal_dashboard(text, text)', 'execute')
     or has_function_privilege('anon', 'growth.portal_dashboard(text, text)', 'execute') then
    fails := fails + 1; log := log || ' page_grant=OPEN';
  else log := log || ' page_grant=ok'; end if;

  raise exception 'RESULTS:% failures=%', log, fails;
end $$;
