-- ============================================================================
-- Migration 0226 — Referral partners and commission.
--
-- Backs the Referral Partnership Agreement (Proposals/Referral-Partnership):
-- partners introduce law firms and earn 20% of what each referred firm
-- actually pays in its first 12 months.
--
--  * public.subscription_payments — a ledger of every subscription payment.
--    Until now only subscriptions.last_payment_at/amount was kept, so earlier
--    payments were lost. A trigger on subscriptions adds a row whenever
--    last_payment_at moves (Paystack webhook and manual-payment verification
--    both do that), without touching either of them. The trigger can never
--    block the payment update itself.
--  * growth.partners — the people who signed the agreement, their bank
--    details and terms (rate, commission months, conversion window).
--  * growth.referrals — a firm (growth lead) registered by a partner. Warnings
--    (already a customer, contacted recently) are worked out on insert; one
--    live referral per lead (first to register wins, clause 7.6).
--  * growth.partner_payouts — commission actually paid out.
--  * growth.commission_lines() — every commission and clawback line, worked
--    out from the ledger (clauses 5.1–5.6, 7.4, 13.4).
--
-- Access: platform owner/administrator only (growth.can_admin()). Sales staff
-- never see partners' bank details or commission. The payment ledger is
-- readable by anyone with the billing area (finance) as well.
-- ============================================================================

-- ── Payment ledger ──────────────────────────────────────────────────────────
create table public.subscription_payments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  amount numeric(14, 2) not null check (amount >= 0),
  currency text not null default 'NGN',
  plan_id uuid references public.plans(id) on delete set null,
  billing_cycle text,
  paid_at timestamptz not null,
  -- paystack / manual: written by the trigger; recorded: entered by an admin;
  -- backfill: the one last payment we knew about when the ledger started.
  source text not null check (source in ('paystack', 'manual', 'recorded', 'backfill')),
  reference text,
  status text not null default 'paid' check (status in ('paid', 'refunded')),
  refunded_at timestamptz,
  note text check (note is null or length(note) <= 1000),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint subscription_payments_refund_date check ((status = 'refunded') = (refunded_at is not null))
);
create index subscription_payments_org_idx on public.subscription_payments (organization_id, paid_at);
create unique index subscription_payments_reference_key on public.subscription_payments (organization_id, reference) where reference is not null;

alter table public.subscription_payments enable row level security;
create policy subscription_payments_select on public.subscription_payments
  for select to authenticated using (public.platform_can('billing'));
grant select on public.subscription_payments to authenticated;
grant all on public.subscription_payments to service_role;
revoke all on public.subscription_payments from anon;

create or replace function public.log_subscription_payment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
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
        from public.plan_prices pp
       where pp.plan_id = new.plan_id and pp.currency = coalesce(new.currency, 'NGN');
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
$$;
revoke all on function public.log_subscription_payment() from public, anon, authenticated;

create trigger trg_log_subscription_payment
  after update of last_payment_at on public.subscriptions
  for each row
  when (new.last_payment_at is not null and new.last_payment_at is distinct from old.last_payment_at)
  execute function public.log_subscription_payment();

-- The last payment we already know about, so the ledger is not empty.
insert into public.subscription_payments (organization_id, amount, currency, plan_id, billing_cycle, paid_at, source, note)
select s.organization_id, coalesce(s.amount, 0), coalesce(s.currency, 'NGN'), s.plan_id, s.billing_cycle, s.last_payment_at, 'backfill',
       'Last payment on record when the payment ledger started'
  from public.subscriptions s
 where s.last_payment_at is not null and s.status = 'active';

-- ── Partners ────────────────────────────────────────────────────────────────
create table growth.partners (
  id uuid primary key default gen_random_uuid(),
  full_name text not null check (length(trim(full_name)) between 1 and 200),
  email text,
  phone text,
  country text check (country is null or country ~ '^[A-Z]{2}$'),
  address text,
  bank_name text,
  account_name text,
  account_number text,
  commission_rate numeric(5, 2) not null default 20 check (commission_rate > 0 and commission_rate <= 100),
  commission_months int not null default 12 check (commission_months between 1 and 120),
  conversion_window_months int not null default 6 check (conversion_window_months between 1 and 60),
  agreement_signed_on date,
  status text not null default 'active' check (status in ('active', 'paused', 'ended')),
  ended_on date,
  -- Ended for fraud or serious misconduct (clause 13.4): no commission on
  -- payments after ended_on.
  forfeited boolean not null default false,
  notes text check (notes is null or length(notes) <= 5000),
  created_by uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint partners_ended_needs_date check (status <> 'ended' or ended_on is not null)
);
create trigger partners_touch before update on growth.partners
  for each row execute function growth.touch_updated_at();

-- ── Referrals ───────────────────────────────────────────────────────────────
create table growth.referrals (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null references growth.partners(id) on delete cascade,
  lead_id uuid not null references growth.leads(id) on delete cascade,
  registered_at timestamptz not null default now(),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  acknowledged_at timestamptz,
  acknowledged_by uuid references public.profiles(id) on delete set null,
  decline_reason text,
  -- Enterprise (clause 5.5): a different rate and/or a total cap.
  commission_rate numeric(5, 2) check (commission_rate is null or (commission_rate > 0 and commission_rate <= 100)),
  commission_cap numeric(14, 2) check (commission_cap is null or commission_cap >= 0),
  prospect_consented boolean not null default false,
  warnings text[] not null default '{}',
  notes text check (notes is null or length(notes) <= 5000),
  created_by uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint referrals_declined_needs_reason check (status <> 'declined' or decline_reason is not null)
);
create unique index referrals_one_live_per_lead on growth.referrals (lead_id) where status in ('pending', 'accepted');
create index referrals_partner_idx on growth.referrals (partner_id);

create or replace function growth.referrals_before_write()
returns trigger
language plpgsql
security definer
set search_path = growth, public
as $$
declare
  v_partner growth.partners;
  v_lead growth.leads;
  v_other record;
  v_last timestamptz;
  v_warn text[] := '{}';
begin
  select * into v_partner from growth.partners where id = new.partner_id;
  select * into v_lead from growth.leads where id = new.lead_id;

  if tg_op = 'INSERT' then
    if v_partner.status <> 'active' then
      raise exception '% is not an active partner, so new referrals cannot be registered', v_partner.full_name;
    end if;

    select r.registered_at, p.full_name into v_other
      from growth.referrals r join growth.partners p on p.id = r.partner_id
     where r.lead_id = new.lead_id and r.status in ('pending', 'accepted')
     limit 1;
    if found then
      raise exception 'This firm was already registered by % on %', v_other.full_name, to_char(v_other.registered_at, 'DD Mon YYYY');
    end if;

    if v_lead.stage = 'customer'
       or (v_lead.organization_id is not null and exists (
             select 1 from public.subscription_payments sp
              where sp.organization_id = v_lead.organization_id and sp.status = 'paid' and sp.paid_at < new.registered_at)) then
      v_warn := array_append(v_warn, 'Already a paying customer');
    end if;

    select max(a.occurred_at) into v_last
      from growth.activities a
     where a.lead_id = new.lead_id
       and a.type in ('call', 'email', 'linkedin', 'whatsapp', 'meeting')
       and a.occurred_at > new.registered_at - interval '90 days'
       and a.occurred_at <= new.registered_at;
    if v_last is not null then
      v_warn := array_append(v_warn, 'We were in contact with this firm on ' || to_char(v_last, 'DD Mon YYYY') || ' (within 90 days)');
    end if;

    if v_lead.stage in ('trial', 'negotiation', 'demo_booked') then
      v_warn := array_append(v_warn, 'Already an active sales opportunity (stage: ' || v_lead.stage || ')');
    end if;

    new.warnings := v_warn;
  end if;

  if tg_op = 'UPDATE' and new.status is distinct from old.status then
    if new.status = 'pending' then
      new.acknowledged_at := null;
      new.acknowledged_by := null;
    else
      new.acknowledged_at := coalesce(new.acknowledged_at, now());
      new.acknowledged_by := coalesce(new.acknowledged_by, auth.uid());
    end if;
  end if;
  if new.status <> 'declined' then new.decline_reason := null; end if;
  new.updated_at := now();
  return new;
end;
$$;
create trigger referrals_before_write before insert or update on growth.referrals
  for each row execute function growth.referrals_before_write();

-- Note referrals on the lead's history.
create or replace function growth.referrals_after_write()
returns trigger
language plpgsql
security definer
set search_path = growth, public
as $$
declare
  v_name text;
begin
  select full_name into v_name from growth.partners where id = new.partner_id;
  if tg_op = 'INSERT' then
    insert into growth.activities (lead_id, type, body, meta, actor_id)
    values (new.lead_id, 'note', 'Referral registered by partner ' || v_name, jsonb_build_object('referral_id', new.id), auth.uid());
  elsif new.status is distinct from old.status and new.status in ('accepted', 'declined') then
    insert into growth.activities (lead_id, type, body, meta, actor_id)
    values (new.lead_id, 'note',
            'Referral from ' || v_name || ' ' || new.status || coalesce(': ' || new.decline_reason, ''),
            jsonb_build_object('referral_id', new.id), auth.uid());
  end if;
  return null;
end;
$$;
create trigger referrals_after_write after insert or update on growth.referrals
  for each row execute function growth.referrals_after_write();

-- ── Payouts ─────────────────────────────────────────────────────────────────
create table growth.partner_payouts (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null references growth.partners(id) on delete cascade,
  amount numeric(14, 2) not null check (amount > 0),
  currency text not null default 'NGN',
  paid_on date not null default current_date,
  reference text,
  note text check (note is null or length(note) <= 1000),
  created_by uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index partner_payouts_partner_idx on growth.partner_payouts (partner_id, paid_on);

-- ── RLS: owner / administrator only ─────────────────────────────────────────
alter table growth.partners enable row level security;
alter table growth.referrals enable row level security;
alter table growth.partner_payouts enable row level security;

create policy partners_all on growth.partners for all to authenticated
  using (growth.can_admin()) with check (growth.can_admin());
create policy referrals_all on growth.referrals for all to authenticated
  using (growth.can_admin()) with check (growth.can_admin());
create policy partner_payouts_all on growth.partner_payouts for all to authenticated
  using (growth.can_admin()) with check (growth.can_admin());

grant select, insert, update, delete on growth.partners, growth.referrals, growth.partner_payouts to authenticated;
grant all on growth.partners, growth.referrals, growth.partner_payouts to service_role;
revoke all on growth.partners, growth.referrals, growth.partner_payouts from anon;

-- ── Commission lines ────────────────────────────────────────────────────────
-- One 'commission' line per eligible payment (in the month it was received)
-- and a negative 'clawback' line when that payment is later refunded
-- (in the month of the refund). Sum the lines up to a date for what has been
-- earned; subtract payouts for what is owed.
create or replace function growth.commission_lines(p_partner uuid default null)
returns table (
  partner_id uuid,
  referral_id uuid,
  lead_id uuid,
  firm_name text,
  payment_id uuid,
  kind text,
  occurred_at timestamptz,
  payment_amount numeric,
  currency text,
  rate numeric,
  commission numeric,
  first_paid_at timestamptz,
  period_ends_at timestamptz
)
language plpgsql
stable
security definer
set search_path = growth, public
as $$
begin
  if not growth.can_admin() then
    raise exception 'Only a platform owner or administrator can see commission' using errcode = '42501';
  end if;

  return query
  with ref as (
    select r.id, r.partner_id, r.lead_id, r.registered_at, r.acknowledged_at, r.commission_cap,
           coalesce(r.commission_rate, p.commission_rate) as rate,
           p.commission_months, p.conversion_window_months, p.forfeited, p.ended_on,
           l.organization_id, f.name as firm_name
      from growth.referrals r
      join growth.partners p on p.id = r.partner_id
      join growth.leads l on l.id = r.lead_id
      join growth.firms f on f.id = l.firm_id
     where r.status = 'accepted'
       and l.organization_id is not null
       and (p_partner is null or r.partner_id = p_partner)
  ),
  firsts as (
    select ref.*, (
             select min(sp.paid_at) from public.subscription_payments sp
              where sp.organization_id = ref.organization_id and sp.status = 'paid'
                and sp.paid_at >= ref.registered_at
           ) as first_paid
      from ref
  ),
  eligible as (
    select e.*, e.first_paid + make_interval(months => e.commission_months) as period_end
      from firsts e
     where e.first_paid is not null
       and e.first_paid <= coalesce(e.acknowledged_at, e.registered_at) + make_interval(months => e.conversion_window_months)
  ),
  pays as (
    select e.id as referral_id, e.partner_id, e.lead_id, e.firm_name, e.rate, e.commission_cap,
           e.first_paid, e.period_end,
           sp.id as payment_id, sp.amount, sp.currency, sp.paid_at, sp.status, sp.refunded_at,
           round(sp.amount * e.rate / 100, 2) as raw
      from eligible e
      join public.subscription_payments sp
        on sp.organization_id = e.organization_id
       and sp.paid_at >= e.first_paid
       and sp.paid_at < e.period_end
     where not (e.forfeited and e.ended_on is not null and sp.paid_at >= e.ended_on::timestamptz)
  ),
  capped as (
    select pays.*,
           case when pays.commission_cap is null then pays.raw
                else least(pays.raw, greatest(pays.commission_cap - coalesce(sum(pays.raw) over (
                       partition by pays.referral_id order by pays.paid_at, pays.payment_id
                       rows between unbounded preceding and 1 preceding), 0), 0))
           end as earned
      from pays
  )
  select c.partner_id, c.referral_id, c.lead_id, c.firm_name, c.payment_id, 'commission'::text, c.paid_at,
         c.amount, c.currency, c.rate, c.earned, c.first_paid, c.period_end
    from capped c
  union all
  select c.partner_id, c.referral_id, c.lead_id, c.firm_name, c.payment_id, 'clawback'::text, c.refunded_at,
         c.amount, c.currency, c.rate, -c.earned, c.first_paid, c.period_end
    from capped c
   where c.status = 'refunded' and c.earned > 0
  order by 7;
end;
$$;
revoke all on function growth.commission_lines(uuid) from public, anon;
grant execute on function growth.commission_lines(uuid) to authenticated, service_role;

-- ── Payment ledger actions (owner / administrator) ──────────────────────────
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
  if not growth.can_admin() then
    raise exception 'Only a platform owner or administrator can record a payment' using errcode = '42501';
  end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Enter the amount received'; end if;
  insert into public.subscription_payments (organization_id, amount, currency, plan_id, billing_cycle, paid_at, source, note, created_by)
  select p_org, p_amount, coalesce(nullif(trim(p_currency), ''), 'NGN'), s.plan_id, s.billing_cycle, p_paid_at, 'recorded', nullif(trim(p_note), ''), auth.uid()
    from (select 1) x left join public.subscriptions s on s.organization_id = p_org
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function growth.set_payment_refunded(p_payment uuid, p_refunded boolean, p_refunded_at timestamptz default null)
returns void
language plpgsql
security definer
set search_path = growth, public
as $$
begin
  if not growth.can_admin() then
    raise exception 'Only a platform owner or administrator can change a payment' using errcode = '42501';
  end if;
  update public.subscription_payments
     set status = case when p_refunded then 'refunded' else 'paid' end,
         refunded_at = case when p_refunded then coalesce(p_refunded_at, now()) end
   where id = p_payment;
  if not found then raise exception 'Payment not found'; end if;
end;
$$;

create or replace function growth.delete_recorded_payment(p_payment uuid)
returns void
language plpgsql
security definer
set search_path = growth, public
as $$
begin
  if not growth.can_admin() then
    raise exception 'Only a platform owner or administrator can delete a payment' using errcode = '42501';
  end if;
  delete from public.subscription_payments where id = p_payment and source = 'recorded';
  if not found then raise exception 'Only payments entered by hand can be deleted. Mark a real payment as refunded instead.'; end if;
end;
$$;

-- Payments of the firms that partners referred (admins see the ledger here
-- without needing the billing area's wider access).
create or replace function growth.referred_payments(p_partner uuid default null)
returns table (
  payment_id uuid, referral_id uuid, partner_id uuid, firm_name text, organization_id uuid,
  amount numeric, currency text, paid_at timestamptz, source text, status text, refunded_at timestamptz, note text
)
language plpgsql
stable
security definer
set search_path = growth, public
as $$
begin
  if not growth.can_admin() then
    raise exception 'Only a platform owner or administrator can see these payments' using errcode = '42501';
  end if;
  return query
  select sp.id, r.id, r.partner_id, f.name, sp.organization_id, sp.amount, sp.currency, sp.paid_at, sp.source, sp.status, sp.refunded_at, sp.note
    from growth.referrals r
    join growth.leads l on l.id = r.lead_id
    join growth.firms f on f.id = l.firm_id
    join public.subscription_payments sp on sp.organization_id = l.organization_id
   where r.status = 'accepted' and (p_partner is null or r.partner_id = p_partner)
   order by sp.paid_at desc;
end;
$$;

revoke all on function growth.record_payment(uuid, numeric, timestamptz, text, text) from public, anon;
revoke all on function growth.set_payment_refunded(uuid, boolean, timestamptz) from public, anon;
revoke all on function growth.delete_recorded_payment(uuid) from public, anon;
revoke all on function growth.referred_payments(uuid) from public, anon;
grant execute on function growth.record_payment(uuid, numeric, timestamptz, text, text) to authenticated, service_role;
grant execute on function growth.set_payment_refunded(uuid, boolean, timestamptz) to authenticated, service_role;
grant execute on function growth.delete_recorded_payment(uuid) to authenticated, service_role;
grant execute on function growth.referred_payments(uuid) to authenticated, service_role;

notify pgrst, 'reload schema';
