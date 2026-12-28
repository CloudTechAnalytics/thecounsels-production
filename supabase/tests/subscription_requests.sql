-- International subscription requests (0254). TESTING ONLY — rolled back by
-- the final raise. Run:
--   supabase db query --remote=<testing ref> --yes -f supabase/tests/subscription_requests.sql
-- Expect "RESULTS: ... failures=0".
do $$
declare
  v_admin uuid := (select id from public.profiles where is_platform_admin and coalesce(platform_role, 'admin') in ('owner', 'admin') limit 1);
  v_user uuid := (select id from public.profiles where not coalesce(is_platform_admin, false) order by created_at desc limit 1);
  v_pro uuid := (select id from public.plans where key = 'professional');
  v_basic uuid := (select id from public.plans where key = 'starter');
  uk uuid; gh uuid; r public.subscription_requests; r2 public.subscription_requests; s public.subscriptions;
  v_trial timestamptz; n int; log text := ''; fails int := 0;
begin
  -- public form (service role)
  r := public.submit_subscription_request('Jane Doe', 'Zzdoe Legal', 'Jane@Example.com', 'United Kingdom', 'professional', 'yearly');
  if r.amount <> 2490 or r.price_list <> 'standard' or r.status <> 'new' or r.email <> 'jane@example.com' then fails := fails + 1; log := log || ' uk_price=' || r.amount; else log := log || ' uk_price=ok'; end if;
  r2 := public.submit_subscription_request('Kofi M', 'Zzaccra Chambers', 'kofi@example.com', 'Ghana', 'professional', 'monthly');
  if r2.amount <> 79 or r2.price_list <> 'africa' then fails := fails + 1; log := log || ' gh_price=' || r2.amount; else log := log || ' gh_price=ok'; end if;
  begin
    perform public.submit_subscription_request('Ade', 'Zz Lagos', 'ade@example.com', 'Nigeria', 'professional', 'monthly');
    fails := fails + 1; log := log || ' ng=ALLOWED';
  exception when others then log := log || ' ng=blocked'; end;
  perform public.submit_subscription_request('Jane Doe', 'Zzdoe Legal', 'jane@example.com', 'United Kingdom', 'starter', 'monthly');
  perform public.submit_subscription_request('Jane Doe', 'Zzdoe Legal', 'jane@example.com', 'United Kingdom', 'starter', 'monthly');
  begin
    perform public.submit_subscription_request('Jane Doe', 'Zzdoe Legal', 'jane@example.com', 'United Kingdom', 'starter', 'monthly');
    fails := fails + 1; log := log || ' flood=ALLOWED';
  exception when others then log := log || ' flood=blocked'; end;

  -- a firm user: cannot read requests or submit directly or approve
  perform set_config('request.jwt.claims', json_build_object('sub', v_user, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  uk := (public.register_organization('Zzdoe Legal', 'zz-doe-legal', v_basic, p_country => 'United Kingdom', p_currency => 'USD')).id;
  gh := (public.register_organization('Zzaccra Chambers', 'zz-accra', v_basic, p_country => 'Ghana', p_currency => 'USD')).id;
  select count(*) into n from public.subscription_requests;
  if n <> 0 then fails := fails + 1; log := log || ' user_read=' || n; else log := log || ' user_read=ok'; end if;
  begin
    perform public.submit_subscription_request('X', 'Zz X', 'x@example.com', 'France', 'starter', 'monthly');
    fails := fails + 1; log := log || ' user_submit=ALLOWED';
  exception when others then log := log || ' user_submit=blocked'; end;
  begin
    perform public.platform_record_subscription_request_payment(r.id, 2490, 'USD', now(), 'REF');
    fails := fails + 1; log := log || ' user_pay=ALLOWED';
  exception when others then log := log || ' user_pay=blocked'; end;
  begin
    update public.subscription_requests set status = 'active' where id = r.id;
    get diagnostics n = row_count;
    if n > 0 then fails := fails + 1; log := log || ' user_write=ALLOWED'; else log := log || ' user_write=blocked'; end if;
  exception when others then log := log || ' user_write=blocked'; end;
  reset role;
  select trial_ends_at into v_trial from public.subscriptions where organization_id = uk;

  -- platform admin
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  select count(*) into n from public.platform_subscription_request_matches(r.id) m where m.organization_id = uk;
  if n <> 1 then fails := fails + 1; log := log || ' match=' || n; else log := log || ' match=ok'; end if;
  begin
    perform public.platform_activate_subscription_request(r.id);
    fails := fails + 1; log := log || ' unpaid_activate=ALLOWED';
  exception when others then log := log || ' unpaid_activate=blocked'; end;
  r := public.platform_invoice_subscription_request(r.id);
  if r.status <> 'invoiced' or r.invoice_no is null then fails := fails + 1; log := log || ' invoice=FAIL'; else log := log || ' invoice=ok'; end if;
  r := public.platform_record_subscription_request_payment(r.id, 2475, 'usd', now() - interval '1 day', 'SWIFT 123');
  begin
    perform public.platform_activate_subscription_request(r.id);
    fails := fails + 1; log := log || ' unlinked_activate=ALLOWED';
  exception when others then log := log || ' unlinked_activate=blocked'; end;
  r := public.platform_link_subscription_request(r.id, uk);
  r := public.platform_activate_subscription_request(r.id);
  reset role;
  select * into s from public.subscriptions where organization_id = uk;
  if r.status <> 'active' or s.status <> 'active' or s.plan_id <> v_pro or s.billing_cycle <> 'yearly'
     or s.current_period_end <> v_trial + interval '1 year' or r.period_end <> s.current_period_end or r.period_start <> v_trial then
    fails := fails + 1; log := log || ' activate=FAIL(' || s.status || ',' || coalesce(s.current_period_end::text, '-') || ')';
  else log := log || ' activate=ok'; end if;
  select count(*) into n from public.subscription_payments where organization_id = uk;
  if n <> 1 or not exists (select 1 from public.subscription_payments where organization_id = uk and amount = 2475 and reference = 'SWIFT 123') then
    fails := fails + 1; log := log || ' ledger=' || n; else log := log || ' ledger=ok'; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  begin
    perform public.platform_activate_subscription_request(r.id);
    fails := fails + 1; log := log || ' twice=ALLOWED';
  exception when others then log := log || ' twice=blocked'; end;
  r2 := public.platform_decline_subscription_request(r2.id, 'Duplicate');
  if r2.status <> 'declined' then fails := fails + 1; log := log || ' decline=FAIL'; else log := log || ' decline=ok'; end if;
  reset role;
  select * into s from public.subscriptions where organization_id = gh;
  if s.status <> 'trialing' then fails := fails + 1; log := log || ' gh_untouched=FAIL'; else log := log || ' gh_untouched=ok'; end if;

  raise exception 'RESULTS:% failures=%', log, fails;
end $$;
