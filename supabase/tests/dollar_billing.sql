-- Dollar billing for firms outside Nigeria (0252). TESTING ONLY — rolled back
-- by the final raise. Run:
--   npx -y supabase@latest db query --remote=<testing ref> --yes -f supabase/tests/dollar_billing.sql
-- Expect "RESULTS: ... failures=0".
do $$
declare
  v_admin uuid := (select id from public.profiles where is_platform_admin and coalesce(platform_role, 'admin') in ('owner', 'admin') limit 1);
  v_user uuid := (select id from public.profiles where not coalesce(is_platform_admin, false) order by created_at desc limit 1);
  v_other uuid := (select id from public.profiles where not coalesce(is_platform_admin, false) order by created_at limit 1);
  v_basic uuid := (select id from public.plans where key = 'starter');
  v_biz uuid := (select id from public.plans where key = 'business');
  uk uuid; ng uuid; s public.subscriptions; q public.transfer_requests; q2 public.transfer_requests; n int; v_trial timestamptz;
  log text := ''; fails int := 0;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', v_user, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  -- the browser asks for naira on purpose
  uk := (public.register_organization('Zz UK Firm', 'zz-uk-firm', v_basic, p_country => 'United Kingdom', p_currency => 'NGN')).id;
  ng := (public.register_organization('Zz NG Firm', 'zz-ng-firm', v_basic, p_country => 'Nigeria', p_currency => 'NGN')).id;
  begin
    perform public.request_manual_payment(uk, v_basic, 'NGN', 'monthly', 'Nigeria');
    fails := fails + 1; log := log || ' uk_naira=ALLOWED';
  exception when others then log := log || ' uk_naira=blocked'; end;
  begin
    perform public.request_transfer_invoice(ng, v_basic, 'monthly');
    fails := fails + 1; log := log || ' ng_usd=ALLOWED';
  exception when others then log := log || ' ng_usd=blocked'; end;
  q := public.request_transfer_invoice(uk, v_basic, 'yearly');
  q2 := public.request_transfer_invoice(uk, v_basic, 'yearly');
  if q.id <> q2.id or q.amount <> 790 or q.currency <> 'USD' then fails := fails + 1; log := log || ' same=FAIL'; else log := log || ' same=ok'; end if;
  q2 := public.request_transfer_invoice(uk, v_biz, 'monthly');
  if q2.id = q.id or q2.amount <> 499 then fails := fails + 1; log := log || ' change=FAIL'; else log := log || ' change=ok'; end if;
  select count(*) into n from public.transfer_requests where organization_id = uk;
  if n <> 2 then fails := fails + 1; log := log || ' own=' || n; else log := log || ' own=ok'; end if;
  begin
    perform public.platform_resolve_transfer(q2.id, 'paid');
    fails := fails + 1; log := log || ' self_approve=ALLOWED';
  exception when others then log := log || ' self_approve=blocked'; end;
  begin
    insert into public.transfer_details (currency, details) values ('EUR', 'attacker bank details');
    fails := fails + 1; log := log || ' bank_write=ALLOWED';
  exception when others then log := log || ' bank_write=blocked'; end;
  begin
    update public.transfer_requests set status = 'paid' where id = q2.id;
    fails := fails + 1; log := log || ' req_write=ALLOWED';
  exception when others then log := log || ' req_write=blocked'; end;
  reset role;

  select * into s from public.subscriptions where organization_id = uk;
  v_trial := s.trial_ends_at;
  if s.currency <> 'USD' or s.amount <> 249 or s.status <> 'trialing' then fails := fails + 1; log := log || ' uk=' || s.currency || s.amount || s.status; else log := log || ' uk=ok'; end if;
  if public.naira_billing_allowed(uk) or not public.naira_billing_allowed(ng) then fails := fails + 1; log := log || ' rule=FAIL'; else log := log || ' rule=ok'; end if;
  select * into s from public.subscriptions where organization_id = ng;
  if s.currency <> 'NGN' or s.amount <> 50000 then fails := fails + 1; log := log || ' ng=' || s.currency || s.amount; else log := log || ' ng=ok'; end if;

  -- another firm's user sees nothing and cannot ask
  perform set_config('request.jwt.claims', json_build_object('sub', v_other, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  select count(*) into n from public.transfer_requests where organization_id = uk;
  if v_other = v_user or n <> 0 then fails := fails + 1; log := log || ' other=' || n; else log := log || ' other=ok'; end if;
  begin
    perform public.request_transfer_invoice(uk, v_basic, 'monthly');
    fails := fails + 1; log := log || ' other_req=ALLOWED';
  exception when others then log := log || ' other_req=blocked'; end;
  reset role;

  -- owner saves bank details and marks it paid
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  insert into public.transfer_details (currency, details) values ('USD', 'Test Bank, not a real account')
    on conflict (currency) do update set details = excluded.details;
  perform public.platform_resolve_transfer(q2.id, 'paid');
  begin
    perform public.platform_resolve_transfer(q2.id, 'paid');
    fails := fails + 1; log := log || ' twice=ALLOWED';
  exception when others then log := log || ' twice=blocked'; end;
  reset role;
  select * into s from public.subscriptions where organization_id = uk;
  if s.status <> 'active' or s.plan_id <> v_biz or s.amount <> 499 or s.current_period_end <> v_trial + interval '1 month' then
    fails := fails + 1; log := log || ' paid=FAIL'; else log := log || ' paid=ok'; end if;
  select count(*) into n from public.subscription_payments where organization_id = uk and currency = 'USD' and amount = 499 and source = 'manual';
  if n <> 1 then fails := fails + 1; log := log || ' ledger=' || n; else log := log || ' ledger=ok'; end if;

  -- a request can be dropped without touching the plan
  perform set_config('request.jwt.claims', json_build_object('sub', v_user, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  q := public.request_transfer_invoice(uk, v_basic, 'monthly');
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  q := public.platform_resolve_transfer(q.id, 'cancelled');
  reset role;
  select * into s from public.subscriptions where organization_id = uk;
  if q.status <> 'cancelled' or s.plan_id <> v_biz then fails := fails + 1; log := log || ' cancel=FAIL'; else log := log || ' cancel=ok'; end if;

  raise exception 'RESULTS:% failures=%', log, fails;
end $$;
