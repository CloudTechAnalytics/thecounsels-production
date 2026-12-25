-- ============================================================================
-- 0252 — Dollar billing for firms outside Nigeria.
--
-- 1. Naira prices are for Nigerian firms only. A new firm anywhere else gets a
--    US dollar subscription whatever the browser sends, and the naira checkout
--    (paystack-init-transaction, request_manual_payment) refuses it. Firms whose
--    subscription is already in naira keep it.
-- 2. Paying by bank transfer no longer locks the workspace. The firm asks for
--    an invoice (transfer_requests, emailed by the transfer-invoice function),
--    keeps using its trial while the money travels, and platform billing staff
--    mark it paid. Paid time starts when the trial or current period ends.
-- 3. transfer_details: the bank details printed on those invoices.
-- ============================================================================

-- -- 1. Naira is for Nigeria --------------------------------------------------
create or replace function public.naira_billing_allowed(p_org uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.subscriptions s
      join public.organizations o on o.id = s.organization_id
     where s.organization_id = p_org
       and (coalesce(s.currency, 'NGN') = 'NGN'
            or trim(coalesce(nullif(s.billing_country, ''), o.settings->>'country', '')) = 'Nigeria'));
$$;
revoke all on function public.naira_billing_allowed(uuid) from public, anon, authenticated;
grant execute on function public.naira_billing_allowed(uuid) to service_role;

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
  if new.currency is distinct from 'NGN' then return new; end if;
  select nullif(trim(coalesce(nullif(new.billing_country, ''), settings->>'country')), ''), upper(nullif(settings->>'currency', ''))
    into v_country, v_cur from public.organizations where id = new.organization_id;
  if v_country = 'Nigeria' or (v_country is null and coalesce(v_cur, 'NGN') = 'NGN') then return new; end if;
  select * into v_price from public.plan_prices where plan_id = new.plan_id and currency = 'USD';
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

  select * into v_price from public.plan_prices where plan_id = p_plan_id and currency = v_currency;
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

-- -- 2. Transfer invoices -----------------------------------------------------
create sequence if not exists public.transfer_invoice_seq;
revoke all on sequence public.transfer_invoice_seq from public, anon, authenticated;

create table public.transfer_requests (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  invoice_no text not null unique,
  plan_id uuid not null references public.plans(id),
  billing_cycle public.billing_cycle not null,
  currency text not null,
  amount numeric(14, 2) not null check (amount > 0),
  status text not null default 'pending' check (status in ('pending', 'paid', 'cancelled')),
  requested_by uuid references public.profiles(id) on delete set null,
  emailed_at timestamptz,
  resolved_at timestamptz,
  resolved_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index transfer_requests_one_pending on public.transfer_requests (organization_id) where status = 'pending';
alter table public.transfer_requests enable row level security;
create policy transfer_requests_select on public.transfer_requests
  for select to authenticated
  using ((select public.platform_can('billing')) or public.has_permission(organization_id, 'organization.manage'));
revoke all on public.transfer_requests from anon, authenticated;
grant select on public.transfer_requests to authenticated;
grant all on public.transfer_requests to service_role;

-- The firm asks for an invoice. Changes nothing about its access or plan.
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
  select * into v_price from public.plan_prices where plan_id = p_plan_id and currency = 'USD';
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
revoke all on function public.request_transfer_invoice(uuid, uuid, public.billing_cycle) from public, anon;
grant execute on function public.request_transfer_invoice(uuid, uuid, public.billing_cycle) to authenticated;

-- Billing staff: the money arrived, or the request is dropped.
create or replace function public.platform_resolve_transfer(p_request uuid, p_action text)
returns public.transfer_requests
language plpgsql
security definer
set search_path = public
as $$
declare
  v_req public.transfer_requests;
  v_sub public.subscriptions;
  v_start timestamptz := now();
  v_end timestamptz;
begin
  if not public.platform_can('billing') then
    raise exception 'Only platform billing staff can confirm a transfer' using errcode = '42501';
  end if;
  if p_action not in ('paid', 'cancelled') then raise exception 'Unknown action: %', p_action; end if;
  select * into v_req from public.transfer_requests where id = p_request for update;
  if v_req.id is null then raise exception 'Request not found' using errcode = 'P0002'; end if;
  if v_req.status <> 'pending' then raise exception 'This invoice is already %', v_req.status; end if;

  if p_action = 'paid' then
    select * into v_sub from public.subscriptions where organization_id = v_req.organization_id for update;
    -- Time already owed (rest of the trial or of a paid period) is kept.
    if v_sub.status = 'trialing' then v_start := greatest(now(), coalesce(v_sub.trial_ends_at, now()));
    elsif v_sub.status = 'active' then v_start := greatest(now(), coalesce(v_sub.current_period_end, now()));
    end if;
    v_end := v_start + case v_req.billing_cycle::text
      when 'quarterly' then interval '3 months' when 'semiannual' then interval '6 months'
      when 'yearly' then interval '1 year' else interval '1 month' end;
    update public.subscriptions
       set plan_id = v_req.plan_id, billing_cycle = v_req.billing_cycle, amount = v_req.amount, currency = v_req.currency,
           payment_method = 'manual', payment_status = 'verified', provider = 'manual', status = 'active',
           last_payment_at = now(), current_period_end = v_end, next_billing_date = v_end
     where id = v_sub.id;
    update public.organizations set status = 'active' where id = v_req.organization_id and status <> 'active';
  end if;

  update public.transfer_requests set status = p_action, resolved_at = now(), resolved_by = auth.uid()
   where id = p_request returning * into v_req;
  perform public.log_audit(v_req.organization_id, 'subscription.transfer_' || p_action, 'subscription', v_sub.id,
    format('Invoice %s marked %s', v_req.invoice_no, p_action), jsonb_build_object('invoice_no', v_req.invoice_no, 'amount', v_req.amount), true);
  return v_req;
end;
$$;
revoke all on function public.platform_resolve_transfer(uuid, text) from public, anon;
grant execute on function public.platform_resolve_transfer(uuid, text) to authenticated;

-- -- 3. Bank details on the invoice -------------------------------------------
create table public.transfer_details (
  currency text primary key check (currency ~ '^[A-Z]{3}$'),
  details text not null check (length(trim(details)) between 10 and 2000),
  updated_by uuid references public.profiles(id) on delete set null default auth.uid(),
  updated_at timestamptz not null default now()
);
alter table public.transfer_details enable row level security;
create policy transfer_details_select on public.transfer_details for select to authenticated using (public.platform_can('billing'));
create policy transfer_details_insert on public.transfer_details for insert to authenticated with check (public.is_platform_admin());
create policy transfer_details_update on public.transfer_details for update to authenticated using (public.is_platform_admin()) with check (public.is_platform_admin());
revoke all on public.transfer_details from anon, authenticated;
grant select, insert, update on public.transfer_details to authenticated;
grant all on public.transfer_details to service_role;

notify pgrst, 'reload schema';
