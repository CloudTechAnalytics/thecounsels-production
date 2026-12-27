-- Africa dollar prices + pricing checks (0253). TESTING ONLY — rolled back by
-- the final raise. Run:
--   supabase db query --remote=<testing ref> --yes -f supabase/tests/africa_pricing.sql
-- Expect "RESULTS: ... failures=0".
do $$
declare
  v_admin uuid := (select id from public.profiles where is_platform_admin and coalesce(platform_role, 'admin') in ('owner', 'admin') limit 1);
  v_user uuid := (select id from public.profiles where not coalesce(is_platform_admin, false) order by created_at desc limit 1);
  v_basic uuid := (select id from public.plans where key = 'starter');
  v_pro uuid := (select id from public.plans where key = 'professional');
  gh uuid; us uuid; ng uuid; s public.subscriptions; q public.transfer_requests; n int;
  log text := ''; fails int := 0;
  procedure_check text;
begin
  -- price lists
  select count(*) into n from public.plan_prices where price_list = 'africa' and currency = 'USD';
  if n = 3 then log := log || ' africa_rows=ok'; else fails := fails + 1; log := log || ' africa_rows=' || n; end if;
  if public.price_list_for_country('Ghana') = 'africa' and public.price_list_for_country('Nigeria') = 'standard'
     and public.price_list_for_country('United States') = 'standard' and public.price_list_for_country('Côte d’Ivoire') = 'africa'
  then log := log || ' lists=ok'; else fails := fails + 1; log := log || ' lists=BAD'; end if;
  if (public.plan_price_row(v_pro, 'USD', 'africa')).price_monthly = 79 and (public.plan_price_row(v_pro, 'USD', 'standard')).price_monthly = 249
     and (public.plan_price_row(v_pro, 'USD', null)).price_monthly = 249 and (public.plan_price_row(v_pro, 'NGN', 'africa')).price_monthly = 50000
  then log := log || ' price_row=ok'; else fails := fails + 1; log := log || ' price_row=BAD'; end if;

  -- sign-ups
  perform set_config('request.jwt.claims', json_build_object('sub', v_user, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  gh := (public.register_organization('Zz GH Firm', 'zz-gh-firm', v_basic, p_country => 'Ghana', p_currency => 'USD')).id;
  us := (public.register_organization('Zz US Firm', 'zz-us-firm', v_basic, p_country => 'United States', p_currency => 'USD')).id;
  ng := (public.register_organization('Zz NG Firm', 'zz-ng-firm', v_basic, p_country => 'Nigeria', p_currency => 'NGN')).id;

  select * into s from public.subscriptions where organization_id = gh;
  if s.currency = 'USD' and s.amount = (public.plan_price_row(s.plan_id, 'USD', 'africa')).price_monthly and s.amount < (public.plan_price_row(s.plan_id, 'USD', 'standard')).price_monthly
  then log := log || ' gh_signup=ok(' || s.amount || ')'; else fails := fails + 1; log := log || ' gh_signup=BAD(' || coalesce(s.currency, '?') || ' ' || coalesce(s.amount::text, 'null') || ')'; end if;
  select * into s from public.subscriptions where organization_id = us;
  if s.currency = 'USD' and s.amount = (public.plan_price_row(s.plan_id, 'USD', 'standard')).price_monthly
  then log := log || ' us_signup=ok(' || s.amount || ')'; else fails := fails + 1; log := log || ' us_signup=BAD(' || coalesce(s.amount::text, 'null') || ')'; end if;
  select * into s from public.subscriptions where organization_id = ng;
  if s.currency = 'NGN' then log := log || ' ng_signup=ok'; else fails := fails + 1; log := log || ' ng_signup=BAD'; end if;

  -- invoices
  q := public.request_transfer_invoice(gh, v_pro, 'yearly');
  if q.amount = 790 then log := log || ' gh_invoice=ok'; else fails := fails + 1; log := log || ' gh_invoice=' || q.amount; end if;
  q := public.request_transfer_invoice(us, v_pro, 'yearly');
  if q.amount = 2490 then log := log || ' us_invoice=ok'; else fails := fails + 1; log := log || ' us_invoice=' || q.amount; end if;

  -- sign-up locations (as the firm)
  perform public.record_signup_location(ng, 'us', 'America/New_York');
  perform public.record_signup_location(ng, 'NG', 'Africa/Lagos');           -- a second report must not overwrite
  perform public.record_signup_location(gh, 'GH', 'Africa/Accra');
  perform public.record_signup_location(us, 'US', 'America/Chicago');
  begin
    perform * from public.platform_pricing_flags(false);
    fails := fails + 1; log := log || ' firm_reads_flags=ALLOWED';
  exception when others then log := log || ' firm_reads_flags=blocked'; end;
  begin
    perform public.platform_review_pricing_flag(ng, 'x');
    fails := fails + 1; log := log || ' firm_reviews=ALLOWED';
  exception when others then log := log || ' firm_reviews=blocked'; end;

  -- the platform's view
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  select count(*) into n from public.platform_pricing_flags(false) f where f.organization_id = ng and cardinality(f.reasons) = 2;
  if n = 1 then log := log || ' ng_flagged=ok'; else fails := fails + 1; log := log || ' ng_flagged=' || n; end if;
  select count(*) into n from public.platform_pricing_flags(false) f where f.organization_id in (gh, us);
  if n = 0 then log := log || ' honest_not_flagged=ok'; else fails := fails + 1; log := log || ' honest_flagged=' || n; end if;
  perform public.platform_review_pricing_flag(ng, 'Checked: real Lagos firm, partner abroad');
  select count(*) into n from public.platform_pricing_flags(false) f where f.organization_id = ng;
  if n = 0 then log := log || ' reviewed_hidden=ok'; else fails := fails + 1; log := log || ' reviewed_hidden=BAD'; end if;
  select count(*) into n from public.platform_pricing_flags(true) f where f.organization_id = ng and f.review_note is not null;
  if n = 1 then log := log || ' reviewed_listed=ok'; else fails := fails + 1; log := log || ' reviewed_listed=BAD'; end if;

  -- a card from abroad on an Africa-priced firm (what the Paystack webhook writes)
  perform set_config('role', 'postgres', true);
  update public.pricing_signals set card_country = 'US', card_at = now() where organization_id = gh;
  perform set_config('role', 'authenticated', true);
  select count(*) into n from public.platform_pricing_flags(false) f where f.organization_id = gh;
  if n = 1 then log := log || ' gh_card_flagged=ok'; else fails := fails + 1; log := log || ' gh_card_flagged=' || n; end if;

  raise exception 'RESULTS:% failures=%', log, fails;
end $$;
