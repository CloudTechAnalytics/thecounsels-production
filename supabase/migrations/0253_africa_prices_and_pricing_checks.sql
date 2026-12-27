-- ============================================================================
-- 0253 — Africa dollar prices, and pricing checks.
--
-- 1. A second price list. plan_prices gets price_list ('standard' | 'africa');
--    firms in an African country other than Nigeria pay the Africa dollar
--    price (Basic 25, Professional 79, Business 159 a month). Nigeria keeps
--    naira; everyone else keeps the standard dollar price. Every price lookup
--    goes through plan_price_row(), which prefers the firm's list and falls
--    back to 'standard', so a second USD row is never picked at random.
-- 2. Pricing checks. pricing_signals records where a firm signed up from (the
--    hosting's IP country and the device time zone, reported by the browser,
--    best effort) and the country of the card it paid with (from Paystack,
--    server side). A firm on naira or Africa pricing whose card or sign-up
--    location points elsewhere is flagged for review. Flags never block anyone.
-- ============================================================================

-- -- 1. Price lists ----------------------------------------------------------
alter table public.plan_prices add column if not exists price_list text not null default 'standard'
  check (price_list in ('standard', 'africa'));
alter table public.plan_prices drop constraint if exists plan_prices_plan_id_currency_key;
alter table public.plan_prices drop constraint if exists plan_prices_plan_currency_list_key;
alter table public.plan_prices add constraint plan_prices_plan_currency_list_key unique (plan_id, currency, price_list);

-- The sign-up form's African countries (src/shared/lib/price-list.ts mirrors this).
create or replace function public.is_african_country(p_country text)
returns boolean language sql immutable as $$
  select trim(coalesce(p_country, '')) = any (array['Algeria','Angola','Benin','Botswana','Burkina Faso','Burundi','Cabo Verde','Cameroon','Central African Republic','Chad','Comoros','Congo','Côte d’Ivoire','Democratic Republic of the Congo','Djibouti','Egypt','Equatorial Guinea','Eritrea','Eswatini','Ethiopia','Gabon','Gambia','Ghana','Guinea','Guinea-Bissau','Kenya','Lesotho','Liberia','Libya','Madagascar','Malawi','Mali','Mauritania','Mauritius','Morocco','Mozambique','Namibia','Niger','Nigeria','Rwanda','Senegal','Seychelles','Sierra Leone','Somalia','South Africa','South Sudan','Sudan','São Tomé and Príncipe','Tanzania','Togo','Tunisia','Uganda','Zambia','Zimbabwe','Republic of the Congo']::text[]);
$$;

create or replace function public.price_list_for_country(p_country text)
returns text language sql immutable as $$
  select case when trim(coalesce(p_country, '')) <> 'Nigeria' and public.is_african_country(p_country) then 'africa' else 'standard' end;
$$;
grant execute on function public.is_african_country(text) to anon, authenticated;
grant execute on function public.price_list_for_country(text) to anon, authenticated;

create or replace function public.price_list_for_org(p_org uuid)
returns text language sql stable security definer set search_path = public as $$
  select public.price_list_for_country(coalesce(nullif(s.billing_country, ''), o.settings->>'country'))
    from public.organizations o left join public.subscriptions s on s.organization_id = o.id
   where o.id = p_org;
$$;
grant execute on function public.price_list_for_org(uuid) to authenticated;

-- The plan's price row in a currency: from the firm's list if it has one, else standard.
create or replace function public.plan_price_row(p_plan uuid, p_currency text, p_list text)
returns public.plan_prices language sql stable set search_path = public as $$
  select * from public.plan_prices
   where plan_id = p_plan and currency = p_currency
   order by (price_list = coalesce(p_list, 'standard')) desc, (price_list = 'standard') desc
   limit 1;
$$;
grant execute on function public.plan_price_row(uuid, text, text) to anon, authenticated;

insert into public.plan_prices (plan_id, currency, price_list, price_monthly, price_quarterly, price_semiannual, price_yearly)
select p.id, 'USD', 'africa', v.m, v.q, v.s, v.y
  from (values ('starter', 25, 68, 128, 250), ('professional', 79, 216, 406, 790), ('business', 159, 435, 817, 1590)) v(k, m, q, s, y)
  join public.plans p on p.key = v.k
on conflict (plan_id, currency, price_list) do nothing;

-- Every function that looks up a price, now list-aware ------------------------
create or replace function public.subscriptions_currency_from_firm()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_country text;
  v_cur text;
  v_price public.plan_prices;
begin
  select nullif(trim(coalesce(nullif(new.billing_country, ''), settings->>'country')), ''), upper(nullif(settings->>'currency', ''))
    into v_country, v_cur from public.organizations where id = new.organization_id;
  -- 0253: a dollar subscription for a firm in Africa takes the Africa price.
  if new.currency = 'USD' then
    if new.amount is not null and public.price_list_for_country(v_country) = 'africa' then
      v_price := public.plan_price_row(new.plan_id, 'USD', 'africa');
      if v_price.price_list = 'africa' then
        new.amount := case new.billing_cycle::text
          when 'quarterly' then v_price.price_quarterly
          when 'semiannual' then v_price.price_semiannual
          when 'yearly' then v_price.price_yearly
          else v_price.price_monthly end;
      end if;
    end if;
    return new;
  end if;
  if new.currency is distinct from 'NGN' then return new; end if;
  if v_country = 'Nigeria' or (v_country is null and coalesce(v_cur, 'NGN') = 'NGN') then return new; end if;
  v_price := public.plan_price_row(new.plan_id, 'USD', public.price_list_for_country(v_country));
  if v_price.id is null then return new; end if;
  new.currency := 'USD';
  if new.amount is not null then
    new.amount := case new.billing_cycle::text
      when 'quarterly' then v_price.price_quarterly
      when 'semiannual' then v_price.price_semiannual
      when 'yearly' then v_price.price_yearly
      else v_price.price_monthly end;
  end if;
  return new;
end;
$$;

create or replace function public.request_manual_payment(
  p_org uuid,
  p_plan_id uuid,
  p_currency text default 'NGN',
  p_billing_cycle public.billing_cycle default 'monthly',
  p_country text default null
)
returns public.subscriptions
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_plan public.plans;
  v_price public.plan_prices;
  v_amount numeric;
  v_currency text := coalesce(nullif(p_currency, ''), 'NGN');
  sub public.subscriptions;
begin
  if not public.has_permission(p_org, 'organization.manage') then
    raise exception 'Not authorized to manage billing for this organization' using errcode = '42501';
  end if;

  -- 0252: naira prices are for firms in Nigeria only.
  if upper(v_currency) = 'NGN' and not public.naira_billing_allowed(p_org) then
    raise exception 'Naira prices are for firms in Nigeria. Your firm is billed in US dollars.' using errcode = 'P0001';
  end if;

  select * into v_plan from public.plans where id = p_plan_id and is_active;
  if v_plan.id is null or v_plan.is_custom then
    raise exception 'Select a valid plan' using errcode = 'P0001';
  end if;

  v_price := public.plan_price_row(p_plan_id, v_currency, public.price_list_for_org(p_org));  -- 0253
  if v_price.id is not null then
    v_amount := case p_billing_cycle
      when 'quarterly' then coalesce(v_price.price_quarterly, v_price.price_monthly * 3)
      when 'semiannual' then coalesce(v_price.price_semiannual, v_price.price_monthly * 6)
      when 'yearly' then v_price.price_yearly
      else v_price.price_monthly
    end;
  elsif v_currency = coalesce(v_plan.currency, 'NGN') then
    v_amount := case p_billing_cycle
      when 'quarterly' then coalesce(v_plan.price_quarterly, v_plan.price_monthly * 3)
      when 'semiannual' then coalesce(v_plan.price_semiannual, v_plan.price_monthly * 6)
      when 'yearly' then v_plan.price_yearly
      else v_plan.price_monthly
    end;
  else
    raise exception 'This plan has no % price set yet — contact support.', v_currency using errcode = 'P0001';
  end if;

  update public.subscriptions
  set plan_id = p_plan_id,
      billing_cycle = p_billing_cycle,
      amount = v_amount,
      currency = v_currency,
      billing_country = coalesce(nullif(p_country, ''), billing_country),
      payment_method = 'manual',
      payment_status = 'pending',
      provider = 'manual',
      status = 'awaiting_payment'
  where organization_id = p_org
  returning * into sub;

  if sub.id is null then
    raise exception 'No subscription found for this organization' using errcode = 'P0002';
  end if;

  perform public.log_audit(
    p_org, 'subscription.manual_payment_requested', 'subscription', sub.id,
    format('Requested manual payment for %s plan — %s %s', v_plan.name, v_currency, v_amount),
    jsonb_build_object('plan', v_plan.key, 'currency', v_currency, 'amount', v_amount, 'billing_cycle', p_billing_cycle, 'country', p_country),
    false
  );

  return sub;
end;
$$;

create or replace function public.request_transfer_invoice(p_org uuid, p_plan_id uuid, p_billing_cycle public.billing_cycle default 'monthly')
returns public.transfer_requests
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sub public.subscriptions;
  v_plan public.plans;
  v_price public.plan_prices;
  v_amount numeric;
  v_req public.transfer_requests;
begin
  if not public.has_permission(p_org, 'organization.manage') then
    raise exception 'Not authorized to manage billing for this organization' using errcode = '42501';
  end if;
  select * into v_sub from public.subscriptions where organization_id = p_org for update;
  if v_sub.id is null then raise exception 'No subscription found for this organization' using errcode = 'P0002'; end if;
  if coalesce(v_sub.currency, 'NGN') = 'NGN' then
    raise exception 'Your firm pays in naira: use the online checkout' using errcode = 'P0001';
  end if;
  if v_sub.status in ('suspended', 'paused') then
    raise exception 'This workspace is on hold. Contact us first.' using errcode = 'P0001';
  end if;
  select * into v_plan from public.plans where id = p_plan_id and is_active;
  if v_plan.id is null or v_plan.is_custom then raise exception 'Select a valid plan' using errcode = 'P0001'; end if;
  v_price := public.plan_price_row(p_plan_id, 'USD', public.price_list_for_org(p_org));  -- 0253
  v_amount := case p_billing_cycle::text
    when 'quarterly' then v_price.price_quarterly
    when 'semiannual' then v_price.price_semiannual
    when 'yearly' then v_price.price_yearly
    else v_price.price_monthly end;
  if v_amount is null then raise exception 'This plan has no US dollar price yet. Contact us.' using errcode = 'P0001'; end if;

  -- Asking again for the same thing returns the same invoice.
  select * into v_req from public.transfer_requests where organization_id = p_org and status = 'pending';
  if v_req.id is not null then
    if v_req.plan_id = p_plan_id and v_req.billing_cycle = p_billing_cycle and v_req.amount = v_amount then return v_req; end if;
    update public.transfer_requests set status = 'cancelled', resolved_at = now() where id = v_req.id;
  end if;

  insert into public.transfer_requests (organization_id, invoice_no, plan_id, billing_cycle, currency, amount, requested_by)
  values (p_org, 'TC-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('public.transfer_invoice_seq')::text, 4, '0'),
          p_plan_id, p_billing_cycle, 'USD', v_amount, auth.uid())
  returning * into v_req;
  perform public.log_audit(p_org, 'subscription.transfer_invoice_requested', 'subscription', v_sub.id,
    format('Invoice %s requested: %s plan, USD %s', v_req.invoice_no, v_plan.name, v_amount),
    jsonb_build_object('invoice_no', v_req.invoice_no, 'plan', v_plan.key, 'amount', v_amount, 'billing_cycle', p_billing_cycle), false);
  return v_req;
end;
$$;

CREATE OR REPLACE FUNCTION public.register_organization(p_name text, p_slug text, p_plan_id uuid, p_legal_name text DEFAULT NULL::text, p_country text DEFAULT NULL::text, p_timezone text DEFAULT NULL::text, p_website text DEFAULT NULL::text, p_industry text DEFAULT NULL::text, p_user_count text DEFAULT NULL::text, p_practice_areas text[] DEFAULT NULL::text[], p_registrant_role text DEFAULT 'managing_partner'::text, p_currency text DEFAULT 'NGN'::text)
 RETURNS organizations
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  org public.organizations;
  v_uid uuid := auth.uid();
  v_slug text;
  v_base_slug text;
  v_suffix int := 1;
  v_role_id uuid;
  v_role_key public.role_key;
  v_plan public.plans;
  v_trial_plan public.plans;
  v_settings public.registration_settings;
  v_trial_days integer;
  v_price public.plan_prices;
  v_amount numeric;
begin
  if v_uid is null then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;

  -- (multi-org block intentionally removed â€” see migration header)

  select * into v_plan from public.plans where id = p_plan_id and is_active;
  if v_plan.id is null then
    raise exception 'Select a valid plan' using errcode = 'P0001';
  end if;

  select * into v_settings from public.registration_settings where id = true;
  select * into v_trial_plan from public.plans where id = v_settings.trial_plan_id and is_active;
  if v_trial_plan.id is null then
    select * into v_trial_plan from public.plans where key = 'professional' and is_active;
  end if;
  if v_trial_plan.id is null then
    v_trial_plan := v_plan;
  end if;
  v_trial_days := coalesce(v_settings.trial_duration_days, v_trial_plan.trial_duration_days, 30);

  v_base_slug := lower(regexp_replace(coalesce(nullif(trim(p_slug), ''), p_name), '[^a-zA-Z0-9]+', '-', 'g'));
  v_base_slug := trim(both '-' from v_base_slug);
  if v_base_slug = '' then v_base_slug := 'firm'; end if;

  v_slug := v_base_slug;
  while exists (select 1 from public.organizations where slug = v_slug) loop
    v_suffix := v_suffix + 1;
    v_slug := v_base_slug || '-' || v_suffix;
  end loop;

  insert into public.organizations (name, slug, legal_name, status, timezone, website, industry, organization_type, settings)
  values (
    p_name, v_slug, nullif(p_legal_name, ''), 'trial', coalesce(nullif(p_timezone, ''), 'UTC'),
    nullif(p_website, ''), nullif(p_industry, ''), 'customer',
    jsonb_build_object('country', p_country, 'user_count_band', p_user_count, 'practice_areas', coalesce(p_practice_areas, '{}'))
  )
  returning * into org;

  v_price := public.plan_price_row(v_trial_plan.id, coalesce(nullif(p_currency, ''), 'NGN'), public.price_list_for_country(p_country));  -- 0253
  if v_price.id is not null then
    v_amount := v_price.price_monthly;
  else
    v_amount := v_trial_plan.price_monthly;
  end if;

  insert into public.subscriptions (organization_id, plan_id, status, billing_cycle, seats, amount, currency, billing_country, trial_ends_at, current_period_end)
  values (
    org.id, v_trial_plan.id, 'trialing', 'monthly', coalesce(v_trial_plan.max_users, 5), v_amount,
    coalesce(nullif(p_currency, ''), v_trial_plan.currency, 'NGN'),
    nullif(p_country, ''),
    now() + (v_trial_days || ' days')::interval,
    now() + (v_trial_days || ' days')::interval
  );

  begin
    v_role_key := p_registrant_role::public.role_key;
  exception when invalid_text_representation then
    v_role_key := null;
  end;
  if v_role_key is null or not exists (select 1 from public.roles where key = v_role_key) then
    v_role_key := 'managing_partner';
  end if;
  select id into v_role_id from public.roles where key = v_role_key;

  insert into public.memberships (organization_id, user_id, role_id, status, is_owner, joined_at)
  values (org.id, v_uid, v_role_id, 'active', true, now());

  update public.profiles set default_organization_id = coalesce(default_organization_id, org.id) where id = v_uid;

  perform public.log_audit(
    org.id, 'organization.self_registered', 'organization', org.id,
    'Organization self-registered',
    jsonb_build_object('name', p_name, 'intended_plan', v_plan.key, 'trial_plan', v_trial_plan.key, 'registrant_role', v_role_key, 'currency', coalesce(nullif(p_currency, ''), 'NGN')),
    false
  );

  return org;
end;
$function$
;


CREATE OR REPLACE FUNCTION public.log_subscription_payment()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_amount numeric;
  v_source text;
  v_ref text;
begin
  begin
    v_source := case when new.payment_method = 'manual' then 'manual' else 'paystack' end;
    v_ref := case when v_source = 'paystack' then new.paystack_transaction_reference end;

    -- Paystack sends charge.success and subscription.create for one payment;
    -- both move last_payment_at. Treat anything within 2 hours as the same.
    if exists (
      select 1 from public.subscription_payments sp
      where sp.organization_id = new.organization_id
        and sp.source in ('paystack', 'manual')
        and (sp.paid_at > new.last_payment_at - interval '2 hours'
             or (v_ref is not null and sp.reference = v_ref))
    ) then
      return null;
    end if;

    v_amount := new.amount;
    if v_amount is null then
      select case new.billing_cycle
               when 'quarterly' then pp.price_quarterly
               when 'semiannual' then pp.price_semiannual
               when 'yearly' then pp.price_yearly
               else pp.price_monthly end
        into v_amount
        from public.plan_price_row(new.plan_id, coalesce(new.currency, 'NGN'), public.price_list_for_org(new.organization_id)) pp;  -- 0253
    end if;

    insert into public.subscription_payments (organization_id, amount, currency, plan_id, billing_cycle, paid_at, source, reference)
    values (new.organization_id, coalesce(v_amount, 0), coalesce(new.currency, 'NGN'), new.plan_id, new.billing_cycle,
            new.last_payment_at, v_source, v_ref);
  exception when others then
    -- Never let the ledger stop a payment from activating a subscription.
    raise warning 'log_subscription_payment failed for org %: %', new.organization_id, sqlerrm;
  end;
  return null;
end;
$function$
;


-- -- 2. Pricing checks ------------------------------------------------------
create table if not exists public.pricing_signals (
  organization_id   uuid primary key references public.organizations(id) on delete cascade,
  signup_ip_country text,          -- ISO code from the hosting (browser-reported, best effort)
  signup_timezone   text,          -- the device's time zone at sign-up
  signup_at         timestamptz,
  card_country      text,          -- ISO code of the last card paid with (Paystack, server side)
  card_at           timestamptz,
  reviewed_at       timestamptz,
  reviewed_by       uuid references public.profiles(id) on delete set null,
  review_note       text
);
alter table public.pricing_signals enable row level security;
drop policy if exists pricing_signals_platform on public.pricing_signals;
create policy pricing_signals_platform on public.pricing_signals
  for select to authenticated using ((select public.platform_can('billing')) or public.is_platform_admin());
revoke all on public.pricing_signals from anon, authenticated;
grant select on public.pricing_signals to authenticated;
grant all on public.pricing_signals to service_role;

-- Right after sign-up the browser reports where it is. The first report wins.
create or replace function public.record_signup_location(p_org uuid, p_ip_country text, p_timezone text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_org_member(p_org) then raise exception 'Not permitted' using errcode = '42501'; end if;
  insert into public.pricing_signals (organization_id, signup_ip_country, signup_timezone, signup_at)
  values (p_org, nullif(upper(left(trim(coalesce(p_ip_country, '')), 2)), ''), nullif(left(trim(coalesce(p_timezone, '')), 64), ''), now())
  on conflict (organization_id) do update
    set signup_ip_country = coalesce(public.pricing_signals.signup_ip_country, excluded.signup_ip_country),
        signup_timezone   = coalesce(public.pricing_signals.signup_timezone, excluded.signup_timezone),
        signup_at         = coalesce(public.pricing_signals.signup_at, excluded.signup_at);
end;
$$;
revoke all on function public.record_signup_location(uuid, text, text) from public, anon;
grant execute on function public.record_signup_location(uuid, text, text) to authenticated;

-- What the platform sees: firms on naira or Africa pricing whose evidence says otherwise.
create or replace function public.platform_pricing_flags(p_include_reviewed boolean default false)
returns table (organization_id uuid, firm text, declared_country text, currency text, price_list text,
               signup_ip_country text, signup_timezone text, card_country text, reasons text[], reviewed_at timestamptz, review_note text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not (public.platform_can('billing') or public.is_platform_admin()) then raise exception 'Not permitted' using errcode = '42501'; end if;
  return query
  with base as (
    select o.id as oid, o.name as oname, coalesce(nullif(s.billing_country, ''), o.settings->>'country') as country, s.currency as cur,
           ps.signup_ip_country as ipc, ps.signup_timezone as tz, ps.card_country as cc, ps.reviewed_at as rv, ps.review_note as rn
      from public.organizations o
      join public.subscriptions s on s.organization_id = o.id
      join public.pricing_signals ps on ps.organization_id = o.id
     where o.deleted_at is null
  ), judged as (
    select b.*, public.price_list_for_country(b.country) as list,
           array_remove(array[
             case when b.cur = 'NGN' and b.cc is not null and b.cc <> 'NG'
                  then 'Pays in naira with a card from ' || b.cc end,
             case when b.cur = 'NGN' and b.ipc is not null and b.ipc <> 'NG'
                  then 'Chose Nigeria but signed up from ' || b.ipc end,
             case when b.cur = 'NGN' and b.tz is not null and b.tz not like 'Africa/%'
                  then 'Chose Nigeria but the device time zone is ' || b.tz end,
             case when b.cur = 'USD' and public.price_list_for_country(b.country) = 'africa' and b.cc is not null
                       and b.cc <> all (array['DZ','AO','BJ','BW','BF','BI','CV','CM','CF','TD','KM','CG','CD','CI','DJ','EG','GQ','ER','SZ','ET','GA','GM','GH','GN','GW','KE','LS','LR','LY','MG','MW','ML','MR','MU','MA','MZ','NA','NE','NG','RW','ST','SN','SC','SL','SO','ZA','SS','SD','TZ','TG','TN','UG','ZM','ZW','EH'])
                  then 'On Africa pricing with a card from ' || b.cc end,
             case when b.cur = 'USD' and public.price_list_for_country(b.country) = 'africa' and b.ipc is not null
                       and b.ipc <> all (array['DZ','AO','BJ','BW','BF','BI','CV','CM','CF','TD','KM','CG','CD','CI','DJ','EG','GQ','ER','SZ','ET','GA','GM','GH','GN','GW','KE','LS','LR','LY','MG','MW','ML','MR','MU','MA','MZ','NA','NE','NG','RW','ST','SN','SC','SL','SO','ZA','SS','SD','TZ','TG','TN','UG','ZM','ZW','EH'])
                  then 'On Africa pricing but signed up from ' || b.ipc end,
             case when b.cur = 'USD' and public.price_list_for_country(b.country) = 'africa' and b.tz is not null
                       and b.tz not like 'Africa/%'
                  then 'On Africa pricing but the device time zone is ' || b.tz end
           ]::text[], null) as why
      from base b
  )
  select j.oid, j.oname, j.country, j.cur, j.list, j.ipc, j.tz, j.cc, j.why, j.rv, j.rn
    from judged j
   where cardinality(j.why) > 0 and (p_include_reviewed or j.rv is null)
   order by j.oname;
end;
$$;
revoke all on function public.platform_pricing_flags(boolean) from public, anon;
grant execute on function public.platform_pricing_flags(boolean) to authenticated;

create or replace function public.platform_review_pricing_flag(p_org uuid, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not (public.platform_can('billing') or public.is_platform_admin()) then raise exception 'Not permitted' using errcode = '42501'; end if;
  update public.pricing_signals set reviewed_at = now(), reviewed_by = auth.uid(), review_note = nullif(trim(coalesce(p_note, '')), '')
   where organization_id = p_org;
  perform public.log_audit(p_org, 'pricing.flag_reviewed', 'organization', p_org, 'Pricing check reviewed', jsonb_build_object('note', p_note), true);
end;
$$;
revoke all on function public.platform_review_pricing_flag(uuid, text) from public, anon;
grant execute on function public.platform_review_pricing_flag(uuid, text) to authenticated;

notify pgrst, 'reload schema';
