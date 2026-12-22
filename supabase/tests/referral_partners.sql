-- Referral partners & commission (0226, ongoing rate 0245). TESTING ONLY — everything is rolled
-- back by the final raise. Run:
--   npx -y supabase@latest db query --remote=<testing ref> --yes -f supabase/tests/referral_partners.sql
-- Expect "RESULTS: ... failures=0".
do $$
declare
  v_admin uuid := (select id from public.profiles where is_platform_admin and coalesce(platform_role, 'admin') in ('owner', 'admin') limit 1);
  v_user uuid := (select id from public.profiles where not coalesce(is_platform_admin, false) limit 1);
  v_org uuid := (select organization_id from public.subscriptions limit 1);
  v_firm uuid; v_lead uuid; v_lead2 uuid; v_partner uuid; v_partner2 uuid; v_ref uuid; v_ref2 uuid;
  v_p1 uuid; v_p2 uuid; v_p3 uuid; v_n int; v_sum numeric; v_txt text;
  log text := ''; fails int := 0;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);

  -- clean slate for this org's ledger inside the transaction
  reset role; delete from public.subscription_payments where organization_id = v_org;
  perform set_config('role', 'authenticated', true);

  insert into growth.firms (name) values ('Zz Test Referral Firm') returning id into v_firm;
  insert into growth.leads (firm_id, organization_id) values (v_firm, v_org) returning id into v_lead;
  insert into growth.partners (full_name) values ('Test Partner A') returning id into v_partner;
  insert into growth.partners (full_name) values ('Test Partner B') returning id into v_partner2;

  -- 1. register + duplicate blocked
  insert into growth.referrals (partner_id, lead_id, registered_at) values (v_partner, v_lead, now() - interval '20 days') returning id into v_ref;
  begin
    insert into growth.referrals (partner_id, lead_id) values (v_partner2, v_lead);
    log := log || ' dup=ALLOWED'; fails := fails + 1;
  exception when others then log := log || ' dup=blocked'; end;

  -- 2. accept sets acknowledgement
  update growth.referrals set status = 'accepted' where id = v_ref;
  select count(*) into v_n from growth.referrals where id = v_ref and acknowledged_at is not null and acknowledged_by = v_admin;
  if v_n <> 1 then fails := fails + 1; log := log || ' ack=MISSING'; else log := log || ' ack=ok'; end if;

  -- 3. payments: trigger from subscriptions (as backend)
  reset role;
  update public.subscriptions set last_payment_at = now() - interval '10 days', amount = 50000, payment_method = 'paystack' where organization_id = v_org;
  update public.subscriptions set last_payment_at = now() - interval '10 days' + interval '5 minutes' where organization_id = v_org; -- duplicate event
  select count(*) into v_n from public.subscription_payments where organization_id = v_org;
  if v_n <> 1 then fails := fails + 1; log := log || ' trigger_rows=' || v_n; else log := log || ' trigger=ok'; end if;
  select id into v_p1 from public.subscription_payments where organization_id = v_org;
  insert into public.subscription_payments (organization_id, amount, paid_at, source) values (v_org, 50000, now() - interval '10 days' + interval '1 month', 'recorded') returning id into v_p2;
  insert into public.subscription_payments (organization_id, amount, paid_at, source) values (v_org, 50000, now() - interval '10 days' + interval '13 months', 'recorded') returning id into v_p3;
  perform set_config('role', 'authenticated', true);

  select count(*), sum(commission) into v_n, v_sum from growth.commission_lines(v_partner);
  -- 20% on the two first-year payments, 12% on the month-13 payment (0245)
  if v_n <> 3 or v_sum <> 26000 then fails := fails + 1; log := log || format(' window=%s/%s', v_n, v_sum); else log := log || ' window=ok'; end if;
  select count(*) into v_n from growth.commission_lines(v_partner) where payment_id = v_p3 and rate = 12 and commission = 6000;
  if v_n <> 1 then fails := fails + 1; log := log || ' ongoing=MISSING'; else log := log || ' ongoing=ok'; end if;

  -- 4. refund -> clawback line
  perform growth.set_payment_refunded(v_p2, true);
  select count(*), sum(commission) into v_n, v_sum from growth.commission_lines(v_partner);
  if v_n <> 4 or v_sum <> 16000 then fails := fails + 1; log := log || format(' clawback=%s/%s', v_n, v_sum); else log := log || ' clawback=ok'; end if;
  perform growth.set_payment_refunded(v_p2, false);

  -- 5. cap of 15,000 and Enterprise rate 10%
  update growth.referrals set commission_cap = 15000 where id = v_ref;
  select sum(commission) into v_sum from growth.commission_lines(v_partner);
  if v_sum <> 15000 then fails := fails + 1; log := log || ' cap=' || v_sum; else log := log || ' cap=ok'; end if;
  update growth.referrals set commission_cap = null, commission_rate = 10 where id = v_ref;
  select sum(commission) into v_sum from growth.commission_lines(v_partner);
  -- Enterprise 10% applies to every payment (the ongoing rate is never higher)
  if v_sum <> 15000 then fails := fails + 1; log := log || ' rate=' || v_sum; else log := log || ' rate=ok'; end if;

  -- 6. warning: existing customer
  insert into growth.firms (name) values ('Zz Test Customer Firm') returning id into v_firm;
  insert into growth.leads (firm_id, organization_id, stage) values (v_firm, v_org, 'customer') returning id into v_lead2;
  insert into growth.referrals (partner_id, lead_id) values (v_partner2, v_lead2) returning id into v_ref2;
  select array_to_string(warnings, '|') into v_txt from growth.referrals where id = v_ref2;
  if v_txt not like '%paying customer%' then fails := fails + 1; log := log || ' warn=' || coalesce(v_txt, 'none'); else log := log || ' warn=ok'; end if;

  update growth.referrals set commission_rate = null where id = v_ref;

  -- 6b. no ongoing rate: first year only
  update growth.partners set ongoing_rate = 0 where id = v_partner;
  select count(*) into v_n from growth.commission_lines(v_partner);
  if v_n <> 2 then fails := fails + 1; log := log || ' no_ongoing=' || v_n; else log := log || ' no_ongoing=ok'; end if;
  update growth.partners set ongoing_rate = 12 where id = v_partner;

  -- 6c. ended (not forfeited): first year still paid, ongoing stops at ended_on
  update growth.partners set status = 'ended', ended_on = (now() - interval '5 days')::date where id = v_partner;
  select count(*) into v_n from growth.commission_lines(v_partner);
  if v_n <> 2 then fails := fails + 1; log := log || ' ended_ongoing=' || v_n; else log := log || ' ended_ongoing=ok'; end if;

  -- 7. forfeited partner: nothing after ended_on
  update growth.partners set status = 'ended', ended_on = (now() - interval '5 days')::date, forfeited = true where id = v_partner;
  select count(*) into v_n from growth.commission_lines(v_partner);
  if v_n <> 1 then fails := fails + 1; log := log || ' forfeit=' || v_n; else log := log || ' forfeit=ok'; end if;

  -- 8. ended partner cannot register
  begin
    insert into growth.firms (name) values ('Zz Test Third Firm') returning id into v_firm;
    insert into growth.leads (firm_id) values (v_firm) returning id into v_lead;
    insert into growth.referrals (partner_id, lead_id) values (v_partner, v_lead);
    fails := fails + 1; log := log || ' ended_register=ALLOWED';
  exception when others then log := log || ' ended_register=blocked'; end;

  -- 9. a firm user sees nothing and cannot call the RPCs
  perform set_config('request.jwt.claims', json_build_object('sub', v_user, 'role', 'authenticated')::text, true);
  select count(*) into v_n from growth.partners;
  if v_n <> 0 then fails := fails + 1; log := log || ' user_sees=' || v_n; end if;
  select count(*) into v_n from public.subscription_payments;
  if v_n <> 0 then fails := fails + 1; log := log || ' user_ledger=' || v_n; end if;
  begin
    perform growth.commission_lines(null);
    fails := fails + 1; log := log || ' user_rpc=ALLOWED';
  exception when others then log := log || ' user_blocked=ok'; end;
  begin
    perform growth.record_payment(v_org, 1000, now());
    fails := fails + 1; log := log || ' user_record=ALLOWED';
  exception when others then null; end;
  begin
    insert into growth.partners (full_name) values ('Sneaky');
    fails := fails + 1; log := log || ' user_insert=ALLOWED';
  exception when others then null; end;

  raise exception 'RESULTS:% failures=%', log, fails;
end $$;
