-- ============================================================================
-- 0254 — International subscription requests.
--
-- Firms outside Nigeria do not check out online. From the public pricing page
-- they send a "Request subscription" form (full name, firm, email, country,
-- plan, billing cycle). Platform billing staff then:
--   1. link the request to the firm's workspace,
--   2. send the invoice with payment instructions,
--   3. record the payment once it has arrived and been checked,
--   4. activate the plan. Start and expiry dates are worked out here.
-- Nothing activates without a recorded payment. Naira / Paystack billing is
-- not touched.
--
-- The public form goes through the subscription-request Edge Function (service
-- role), which calls submit_subscription_request(). Anonymous visitors have no
-- direct access to the table.
-- ============================================================================

create sequence if not exists public.subscription_request_seq;
revoke all on sequence public.subscription_request_seq from public, anon, authenticated;

create table public.subscription_requests (
  id uuid primary key default gen_random_uuid(),
  request_no text not null unique,
  full_name text not null check (length(trim(full_name)) between 2 and 120),
  firm_name text not null check (length(trim(firm_name)) between 2 and 160),
  email text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' and length(email) <= 254),
  country text not null check (length(trim(country)) between 2 and 80),
  plan_id uuid not null references public.plans(id),
  billing_cycle public.billing_cycle not null,
  price_list text not null check (price_list in ('standard', 'africa')),
  currency text not null default 'USD',
  amount numeric(14, 2) not null check (amount > 0),
  status text not null default 'new' check (status in ('new', 'invoiced', 'paid', 'active', 'declined')),
  organization_id uuid references public.organizations(id) on delete set null,
  invoice_no text unique,
  invoiced_at timestamptz,
  invoice_count int not null default 0,
  paid_amount numeric(14, 2) check (paid_amount is null or paid_amount > 0),
  paid_currency text,
  paid_at timestamptz,
  payment_reference text check (payment_reference is null or length(payment_reference) <= 200),
  payment_recorded_by uuid references public.profiles(id) on delete set null,
  payment_recorded_at timestamptz,
  period_start timestamptz,
  period_end timestamptz,
  activated_at timestamptz,
  activated_by uuid references public.profiles(id) on delete set null,
  confirmation_emailed_at timestamptz,
  decline_reason text check (decline_reason is null or length(decline_reason) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index subscription_requests_status on public.subscription_requests (status, created_at desc);
create index subscription_requests_email on public.subscription_requests (lower(email), created_at desc);

alter table public.subscription_requests enable row level security;
create policy subscription_requests_select on public.subscription_requests
  for select to authenticated using ((select public.platform_can('billing')));
revoke all on public.subscription_requests from anon, authenticated;
grant select on public.subscription_requests to authenticated;
grant all on public.subscription_requests to service_role;

create or replace function public.subscription_requests_touch()
returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
create trigger trg_subscription_requests_touch before update on public.subscription_requests
  for each row execute function public.subscription_requests_touch();

-- -- Public form (service role only, via the Edge Function) -------------------
create or replace function public.submit_subscription_request(
  p_full_name text, p_firm_name text, p_email text, p_country text, p_plan_key text, p_billing_cycle text
)
returns public.subscription_requests
language plpgsql
security definer
set search_path = public
as $$
declare
  v_plan public.plans;
  v_list text;
  v_price public.plan_prices;
  v_cycle public.billing_cycle;
  v_amount numeric;
  v_email text := lower(trim(p_email));
  v_country text := trim(p_country);
  v_req public.subscription_requests;
begin
  if v_country = 'Nigeria' then
    raise exception 'Firms in Nigeria pay online in naira: start your free trial and subscribe from Firm Settings.' using errcode = 'P0001';
  end if;
  if p_billing_cycle not in ('monthly', 'quarterly', 'semiannual', 'yearly') then
    raise exception 'Choose how often you want to pay' using errcode = 'P0001';
  end if;
  v_cycle := p_billing_cycle::public.billing_cycle;
  select * into v_plan from public.plans where key = p_plan_key and is_active and not coalesce(is_custom, false);
  if v_plan.id is null then raise exception 'Choose a plan' using errcode = 'P0001'; end if;

  -- A few requests per address a day is plenty; more is a mistake or abuse.
  if (select count(*) from public.subscription_requests where lower(email) = v_email and created_at > now() - interval '1 day') >= 3 then
    raise exception 'We already have your request. We will be in touch by email shortly.' using errcode = 'P0001';
  end if;
  if (select count(*) from public.subscription_requests where created_at > now() - interval '1 hour') >= 50 then
    raise exception 'Too many requests right now. Please try again later or email us.' using errcode = 'P0001';
  end if;

  v_list := public.price_list_for_country(v_country);
  select * into v_price from public.plan_price_row(v_plan.id, 'USD', v_list);
  v_amount := case v_cycle::text
    when 'quarterly' then v_price.price_quarterly
    when 'semiannual' then v_price.price_semiannual
    when 'yearly' then v_price.price_yearly
    else v_price.price_monthly end;
  if v_amount is null or v_amount <= 0 then
    raise exception 'This plan has no US dollar price yet. Please email us.' using errcode = 'P0001';
  end if;

  insert into public.subscription_requests (request_no, full_name, firm_name, email, country, plan_id, billing_cycle, price_list, currency, amount)
  values ('SR-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('public.subscription_request_seq')::text, 4, '0'),
          trim(p_full_name), trim(p_firm_name), v_email, v_country, v_plan.id, v_cycle, v_list, 'USD', v_amount)
  returning * into v_req;
  return v_req;
end;
$$;
revoke all on function public.submit_subscription_request(text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.submit_subscription_request(text, text, text, text, text, text) to service_role;

-- -- Billing staff ------------------------------------------------------------
create or replace function public.subscription_request_guard()
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if not public.platform_can('billing') then
    raise exception 'Only platform billing staff can manage subscription requests' using errcode = '42501';
  end if;
end;
$$;
revoke all on function public.subscription_request_guard() from public, anon;
grant execute on function public.subscription_request_guard() to authenticated;

-- Workspaces that may belong to the requester: same email as a member, or a similar firm name.
create or replace function public.platform_subscription_request_matches(p_request uuid)
returns table (organization_id uuid, name text, country text, status text, subscription_status text, reason text)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_req public.subscription_requests;
  v_word text;
begin
  perform public.subscription_request_guard();
  select * into v_req from public.subscription_requests where id = p_request;
  if v_req.id is null then raise exception 'Request not found' using errcode = 'P0002'; end if;
  -- The longest word of the firm's name ("Adeyemi" in "The Adeyemi Chambers").
  select regexp_replace(w, '[%_\\]', '', 'g') into v_word
    from regexp_split_to_table(trim(v_req.firm_name), '\s+') w order by length(w) desc limit 1;
  return query
  with hits as (
    select m.organization_id, 'Member with the same email'::text as reason, 1 as rank
      from public.memberships m join public.profiles p on p.id = m.user_id
     where lower(p.email) = v_req.email
    union all
    select o.id, 'Similar firm name', 2
      from public.organizations o
     where length(v_word) >= 4
       and o.name ilike '%' || v_word || '%'
  ), best as (
    select distinct on (h.organization_id) h.organization_id, h.reason, h.rank from hits h order by h.organization_id, h.rank
  )
  select o.id, o.name, o.settings->>'country', o.status::text, s.status::text, b.reason
    from best b join public.organizations o on o.id = b.organization_id
    left join public.subscriptions s on s.organization_id = o.id
   where o.deleted_at is null
   order by b.rank, o.name
   limit 10;
end;
$$;
revoke all on function public.platform_subscription_request_matches(uuid) from public, anon;
grant execute on function public.platform_subscription_request_matches(uuid) to authenticated;

create or replace function public.platform_link_subscription_request(p_request uuid, p_org uuid)
returns public.subscription_requests
language plpgsql
security definer
set search_path = public
as $$
declare
  v_req public.subscription_requests;
begin
  perform public.subscription_request_guard();
  select * into v_req from public.subscription_requests where id = p_request for update;
  if v_req.id is null then raise exception 'Request not found' using errcode = 'P0002'; end if;
  if v_req.status in ('active', 'declined') then raise exception 'This request is already %', v_req.status using errcode = 'P0001'; end if;
  if p_org is not null and not exists (select 1 from public.organizations where id = p_org and deleted_at is null) then
    raise exception 'Workspace not found' using errcode = 'P0002';
  end if;
  update public.subscription_requests set organization_id = p_org where id = p_request returning * into v_req;
  return v_req;
end;
$$;
revoke all on function public.platform_link_subscription_request(uuid, uuid) from public, anon;
grant execute on function public.platform_link_subscription_request(uuid, uuid) to authenticated;

-- Called by the Edge Function (with the staff member's own session) before it emails the invoice.
create or replace function public.platform_invoice_subscription_request(p_request uuid)
returns public.subscription_requests
language plpgsql
security definer
set search_path = public
as $$
declare
  v_req public.subscription_requests;
begin
  perform public.subscription_request_guard();
  select * into v_req from public.subscription_requests where id = p_request for update;
  if v_req.id is null then raise exception 'Request not found' using errcode = 'P0002'; end if;
  if v_req.status not in ('new', 'invoiced') then raise exception 'This request is already %', v_req.status using errcode = 'P0001'; end if;
  update public.subscription_requests
     set invoice_no = coalesce(invoice_no, 'TC-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('public.transfer_invoice_seq')::text, 4, '0')),
         status = 'invoiced'
   where id = p_request returning * into v_req;
  return v_req;
end;
$$;
revoke all on function public.platform_invoice_subscription_request(uuid) from public, anon;
grant execute on function public.platform_invoice_subscription_request(uuid) to authenticated;

create or replace function public.platform_record_subscription_request_payment(
  p_request uuid, p_amount numeric, p_currency text, p_paid_at timestamptz, p_reference text
)
returns public.subscription_requests
language plpgsql
security definer
set search_path = public
as $$
declare
  v_req public.subscription_requests;
begin
  perform public.subscription_request_guard();
  select * into v_req from public.subscription_requests where id = p_request for update;
  if v_req.id is null then raise exception 'Request not found' using errcode = 'P0002'; end if;
  if v_req.status in ('active', 'declined') then raise exception 'This request is already %', v_req.status using errcode = 'P0001'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Enter the amount received' using errcode = 'P0001'; end if;
  if p_paid_at is null or p_paid_at > now() + interval '1 day' then raise exception 'Enter the date the money arrived' using errcode = 'P0001'; end if;
  if coalesce(trim(p_reference), '') = '' then raise exception 'Enter the bank or payment reference' using errcode = 'P0001'; end if;
  update public.subscription_requests
     set status = 'paid', paid_amount = p_amount, paid_currency = upper(coalesce(nullif(trim(p_currency), ''), currency)),
         paid_at = p_paid_at, payment_reference = trim(p_reference),
         payment_recorded_by = auth.uid(), payment_recorded_at = now()
   where id = p_request returning * into v_req;
  return v_req;
end;
$$;
revoke all on function public.platform_record_subscription_request_payment(uuid, numeric, text, timestamptz, text) from public, anon;
grant execute on function public.platform_record_subscription_request_payment(uuid, numeric, text, timestamptz, text) to authenticated;

-- Turns the plan on. Only after a recorded payment, and only for a linked workspace.
create or replace function public.platform_activate_subscription_request(p_request uuid)
returns public.subscription_requests
language plpgsql
security definer
set search_path = public
as $$
declare
  v_req public.subscription_requests;
  v_sub public.subscriptions;
  v_start timestamptz := now();
  v_end timestamptz;
begin
  perform public.subscription_request_guard();
  select * into v_req from public.subscription_requests where id = p_request for update;
  if v_req.id is null then raise exception 'Request not found' using errcode = 'P0002'; end if;
  if v_req.status <> 'paid' or v_req.paid_at is null or v_req.paid_amount is null then
    raise exception 'Record the payment before activating' using errcode = 'P0001';
  end if;
  if v_req.organization_id is null then raise exception 'Link the request to the firm''s workspace first' using errcode = 'P0001'; end if;

  select * into v_sub from public.subscriptions where organization_id = v_req.organization_id for update;
  if v_sub.id is null then raise exception 'That workspace has no subscription record' using errcode = 'P0002'; end if;
  if v_sub.status in ('suspended', 'paused') then
    raise exception 'That workspace is on hold. Lift the hold first.' using errcode = 'P0001';
  end if;
  if v_sub.provider = 'paystack' and v_sub.status = 'active' and coalesce(v_sub.currency, 'NGN') = 'NGN' then
    raise exception 'That workspace already pays in naira through Paystack' using errcode = 'P0001';
  end if;

  -- Days already owed (the rest of a trial or paid period) are kept.
  if v_sub.status = 'trialing' then v_start := greatest(now(), coalesce(v_sub.trial_ends_at, now()));
  elsif v_sub.status = 'active' then v_start := greatest(now(), coalesce(v_sub.current_period_end, now()));
  end if;
  v_end := v_start + case v_req.billing_cycle::text
    when 'quarterly' then interval '3 months' when 'semiannual' then interval '6 months'
    when 'yearly' then interval '1 year' else interval '1 month' end;

  -- The real amount received goes in the payment ledger. Written first, so the
  -- ledger trigger on last_payment_at sees it and does not add a second row.
  insert into public.subscription_payments (organization_id, amount, currency, plan_id, billing_cycle, paid_at, source, reference, note, created_by)
  values (v_req.organization_id, v_req.paid_amount, v_req.paid_currency, v_req.plan_id, v_req.billing_cycle::text, v_req.paid_at,
          'manual', v_req.payment_reference, 'Subscription request ' || v_req.request_no, auth.uid());

  update public.subscriptions
     set plan_id = v_req.plan_id, billing_cycle = v_req.billing_cycle, amount = v_req.amount, currency = v_req.currency,
         billing_country = coalesce(nullif(billing_country, ''), v_req.country),
         payment_method = 'manual', payment_status = 'verified', provider = 'manual', status = 'active',
         last_payment_at = v_req.paid_at, current_period_end = v_end, next_billing_date = v_end
   where id = v_sub.id;
  update public.organizations set status = 'active' where id = v_req.organization_id and status <> 'active';
  -- An in-app invoice for the same firm is no longer needed.
  update public.transfer_requests set status = 'cancelled', resolved_at = now(), resolved_by = auth.uid()
   where organization_id = v_req.organization_id and status = 'pending';

  update public.subscription_requests
     set status = 'active', period_start = v_start, period_end = v_end, activated_at = now(), activated_by = auth.uid()
   where id = p_request returning * into v_req;

  perform public.log_audit(v_req.organization_id, 'subscription.request_activated', 'subscription', v_sub.id,
    format('Subscription request %s activated: %s %s received, paid until %s', v_req.request_no, v_req.paid_currency, v_req.paid_amount, to_char(v_end, 'YYYY-MM-DD')),
    jsonb_build_object('request_no', v_req.request_no, 'amount', v_req.paid_amount, 'reference', v_req.payment_reference,
                       'period_start', v_start, 'period_end', v_end), true);
  return v_req;
end;
$$;
revoke all on function public.platform_activate_subscription_request(uuid) from public, anon;
grant execute on function public.platform_activate_subscription_request(uuid) to authenticated;

create or replace function public.platform_decline_subscription_request(p_request uuid, p_reason text)
returns public.subscription_requests
language plpgsql
security definer
set search_path = public
as $$
declare
  v_req public.subscription_requests;
begin
  perform public.subscription_request_guard();
  select * into v_req from public.subscription_requests where id = p_request for update;
  if v_req.id is null then raise exception 'Request not found' using errcode = 'P0002'; end if;
  if v_req.status = 'active' then raise exception 'This request is already active' using errcode = 'P0001'; end if;
  update public.subscription_requests set status = 'declined', decline_reason = nullif(trim(p_reason), '')
   where id = p_request returning * into v_req;
  return v_req;
end;
$$;
revoke all on function public.platform_decline_subscription_request(uuid, text) from public, anon;
grant execute on function public.platform_decline_subscription_request(uuid, text) to authenticated;

notify pgrst, 'reload schema';
