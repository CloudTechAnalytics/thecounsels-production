-- 0245 — Referral partners: 20% in each firm's first year, then 12% after.
--
-- Until now a partner earned commission_rate (20%) on what a referred firm
-- paid in its first commission_months (12) months, and nothing after. From
-- agreement version RPA-2027-01 the partner earns:
--   * commission_rate (20%) on payments in the firm's first commission_months
--     months, counted from its first payment (unchanged), then
--   * ongoing_rate (12%) on every later payment, for as long as the firm pays
--     and the partnership is in force.
-- When a partnership ends (status 'ended', ended_on set), the partner keeps
-- the first-year rate for the rest of each firm's first year (clause 13.4)
-- but the ongoing rate stops on ended_on. Forfeited partners earn nothing
-- after ended_on, as before.
--
-- The new terms apply to every partner, including those who signed the
-- earlier agreement: they are more generous, and partners are told in writing.

alter table growth.partners
  add column if not exists ongoing_rate numeric(5, 2) not null default 12
    check (ongoing_rate >= 0 and ongoing_rate <= 100);
alter table growth.partners alter column ongoing_rate set default 12;

comment on column growth.partners.commission_months is
  'Months from a referred firm''s first payment that earn commission_rate; payments after that earn ongoing_rate.';
comment on column growth.partners.ongoing_rate is
  'Commission % on payments after the first commission_months months, while the partnership is in force. 0 = none.';

-- The return shape is unchanged; period_ends_at now means "end of the
-- first-year rate", and rate is the rate applied to that payment.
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
           -- An Enterprise rate (clause 5.5) never raises the ongoing rate.
           least(p.ongoing_rate, coalesce(r.commission_rate, p.commission_rate)) as later_rate,
           p.commission_months, p.conversion_window_months, p.forfeited, p.status as partner_status, p.ended_on,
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
    select e.id as referral_id, e.partner_id, e.lead_id, e.firm_name, e.commission_cap,
           e.first_paid, e.period_end,
           sp.id as payment_id, sp.amount, sp.currency, sp.paid_at, sp.status, sp.refunded_at,
           case when sp.paid_at < e.period_end then e.rate else e.later_rate end as pay_rate
      from eligible e
      join public.subscription_payments sp
        on sp.organization_id = e.organization_id
       and sp.paid_at >= e.first_paid
     where not (e.forfeited and e.ended_on is not null and sp.paid_at >= e.ended_on::timestamptz)
       -- First-year payments always count (subject to forfeiture above).
       -- Later payments count only while the partnership is in force.
       and (sp.paid_at < e.period_end
            or not (e.partner_status = 'ended' and e.ended_on is not null and sp.paid_at >= e.ended_on::timestamptz))
  ),
  rated as (
    select pays.*, round(pays.amount * pays.pay_rate / 100, 2) as raw
      from pays
     where pays.pay_rate > 0
  ),
  capped as (
    select rated.*,
           case when rated.commission_cap is null then rated.raw
                else least(rated.raw, greatest(rated.commission_cap - coalesce(sum(rated.raw) over (
                       partition by rated.referral_id order by rated.paid_at, rated.payment_id
                       rows between unbounded preceding and 1 preceding), 0), 0))
           end as earned
      from rated
  )
  select c.partner_id, c.referral_id, c.lead_id, c.firm_name, c.payment_id, 'commission'::text, c.paid_at,
         c.amount, c.currency, c.pay_rate, c.earned, c.first_paid, c.period_end
    from capped c
  union all
  select c.partner_id, c.referral_id, c.lead_id, c.firm_name, c.payment_id, 'clawback'::text, c.refunded_at,
         c.amount, c.currency, c.pay_rate, -c.earned, c.first_paid, c.period_end
    from capped c
   where c.status = 'refunded' and c.earned > 0
  order by 7;
end;
$$;
revoke all on function growth.commission_lines(uuid) from public, anon;
grant execute on function growth.commission_lines(uuid) to authenticated, service_role;
