-- 0248 — Recording payments received outside Paystack, from the Platform
-- Console, and flagging referred firms that are active without a payment.
--
-- Switching a firm to "active" by hand records no money (it can be a demo,
-- a favour, or a transfer still on its way), so the console now asks "Did
-- they pay?" and records the payment in one step. Commission for referral
-- partners follows from that payment, as it always has.
--
-- 1. growth.record_payment: also for Finance staff (platform area 'billing').
-- 2. growth.payment_context(org): recent payments + the referral (if any) and
--    the rate a new payment would earn, for the "Did they pay?" box.
-- 3. growth.unpaid_active_referrals(): accepted referrals whose firm is
--    active but has no payment recorded for its current billing period.

-- ── 1. Who may record a payment ─────────────────────────────────────────────
create or replace function growth.can_record_payments()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select growth.can_admin() or public.platform_can('billing');
$$;
revoke all on function growth.can_record_payments() from public, anon;
grant execute on function growth.can_record_payments() to authenticated, service_role;

create or replace function growth.record_payment(
  p_org uuid, p_amount numeric, p_paid_at timestamptz, p_currency text default 'NGN', p_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = growth, public
as $$
declare
  v_id uuid;
begin
  if not growth.can_record_payments() then
    raise exception 'Only a platform owner, administrator or finance staff can record a payment' using errcode = '42501';
  end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Enter the amount received'; end if;
  if p_paid_at is null or p_paid_at > now() + interval '1 day' then raise exception 'The payment date can''t be in the future'; end if;
  if not exists (select 1 from public.organizations where id = p_org and deleted_at is null) then raise exception 'Firm not found'; end if;
  insert into public.subscription_payments (organization_id, amount, currency, plan_id, billing_cycle, paid_at, source, note, created_by)
  select p_org, p_amount, upper(coalesce(nullif(trim(p_currency), ''), s.currency, 'NGN')), s.plan_id, s.billing_cycle, p_paid_at, 'recorded', nullif(trim(p_note), ''), auth.uid()
    from (select 1) x left join public.subscriptions s on s.organization_id = p_org
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function growth.record_payment(uuid, numeric, timestamptz, text, text) from public, anon;
grant execute on function growth.record_payment(uuid, numeric, timestamptz, text, text) to authenticated, service_role;

-- ── 2. Context for the "Did they pay?" box ──────────────────────────────────
create or replace function growth.payment_context(p_org uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = growth, public
as $$
declare
  v_ref record;
  v_first timestamptz;
  v_rate numeric;
begin
  if not growth.can_record_payments() then
    raise exception 'Only a platform owner, administrator or finance staff can see payments' using errcode = '42501';
  end if;

  select r.id, r.status, r.registered_at, r.acknowledged_at, r.commission_rate as ref_rate, p.full_name,
         p.status as partner_status, p.ended_on, p.forfeited, p.commission_rate, p.commission_months,
         p.conversion_window_months, p.ongoing_rate
    into v_ref
    from growth.referrals r
    join growth.leads l on l.id = r.lead_id
    join growth.partners p on p.id = r.partner_id
   where l.organization_id = p_org and r.status in ('pending', 'accepted')
   order by r.registered_at limit 1;

  if v_ref.id is not null then
    select min(paid_at) into v_first from public.subscription_payments
     where organization_id = p_org and status = 'paid' and paid_at >= v_ref.registered_at;
    v_rate := case
      -- Ended for misconduct: nothing after the end date.
      when v_ref.forfeited and v_ref.ended_on is not null then 0
      -- First payment must fall inside the conversion window.
      when v_first is null and now() > coalesce(v_ref.acknowledged_at, v_ref.registered_at)
                                      + make_interval(months => v_ref.conversion_window_months) then 0
      when v_first is null or now() < v_first + make_interval(months => v_ref.commission_months)
        then coalesce(v_ref.ref_rate, v_ref.commission_rate)
      when v_ref.partner_status = 'ended' then 0
      else least(v_ref.ongoing_rate, coalesce(v_ref.ref_rate, v_ref.commission_rate)) end;
  end if;

  return jsonb_build_object(
    'recent', coalesce((
      select jsonb_agg(jsonb_build_object('paid_at', x.paid_at, 'amount', x.amount, 'currency', x.currency, 'source', x.source, 'status', x.status) order by x.paid_at desc)
        from (select * from public.subscription_payments where organization_id = p_org order by paid_at desc limit 5) x), '[]'::jsonb),
    'referral', case when v_ref.id is null then null else jsonb_build_object(
      'partner_name', v_ref.full_name, 'status', v_ref.status, 'rate', v_rate) end);
end;
$$;
revoke all on function growth.payment_context(uuid) from public, anon;
grant execute on function growth.payment_context(uuid) to authenticated;

-- ── 3. Referred firms that are active but haven't been recorded as paying ──
create or replace function growth.unpaid_active_referrals()
returns table (
  referral_id uuid,
  partner_id uuid,
  partner_name text,
  organization_id uuid,
  firm_name text,
  plan_name text,
  amount numeric,
  currency text,
  billing_cycle text,
  last_paid_at timestamptz
)
language plpgsql
stable
security definer
set search_path = growth, public
as $$
begin
  if not growth.can_admin() then
    raise exception 'Only a platform owner or administrator can see this' using errcode = '42501';
  end if;
  return query
  select r.id, p.id, p.full_name, o.id, o.name, pl.name, s.amount, coalesce(s.currency, 'NGN'), s.billing_cycle::text,
         (select max(sp.paid_at) from public.subscription_payments sp where sp.organization_id = o.id and sp.status = 'paid')
    from growth.referrals r
    join growth.partners p on p.id = r.partner_id
    join growth.leads l on l.id = r.lead_id
    join public.organizations o on o.id = l.organization_id and o.deleted_at is null
    join public.subscriptions s on s.organization_id = o.id
    left join public.plans pl on pl.id = s.plan_id
   where r.status = 'accepted'
     and s.status = 'active'
     and not exists (
       select 1 from public.subscription_payments sp
        where sp.organization_id = o.id and sp.status = 'paid'
          and sp.paid_at > now() - case s.billing_cycle::text
                                     when 'yearly' then interval '370 days'
                                     when 'semiannual' then interval '190 days'
                                     when 'quarterly' then interval '95 days'
                                     else interval '35 days' end)
   order by o.name;
end;
$$;
revoke all on function growth.unpaid_active_referrals() from public, anon;
grant execute on function growth.unpaid_active_referrals() to authenticated;
