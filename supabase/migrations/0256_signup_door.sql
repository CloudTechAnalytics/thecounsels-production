-- ============================================================================
-- 0256 — Which "door" a firm came in through on /get-started.
--
-- /get-started offers two ways into the SAME product for law firms:
--   'firm' — Run your whole firm (lands on the practice dashboard)
--   'hr'   — HR management       (lands in the HR workspace, trial on Business
--                                  so payroll, appraisals etc. aren't locked)
-- Every firm still gets everything its plan includes. This only records the
-- choice (for the console / sales) and decides the first screen.
-- ============================================================================
alter table public.organizations
  add column if not exists signup_door text
  check (signup_door is null or signup_door in ('firm', 'hr'));

-- Set once, right after registration, by the firm's owner. Never changes after.
-- HR door: a brand-new firm still on its first free trial (no payment, made in
-- the last day) has that trial moved to the Business plan, so payroll,
-- appraisals and the other Business HR modules are open during the trial.
-- Same trial length; nothing is charged; after the trial they pick any plan.
create or replace function public.set_signup_door(p_org uuid, p_door text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_business public.plans;
  v_sub public.subscriptions;
  v_country text;
  v_amount numeric;
begin
  if p_door not in ('firm', 'hr') then
    raise exception 'Unknown door';
  end if;
  if not exists (
    select 1 from public.memberships m
     where m.organization_id = p_org and m.user_id = auth.uid() and m.status = 'active' and m.is_owner
  ) then
    raise exception 'Only the firm''s owner can set this' using errcode = '42501';
  end if;

  update public.organizations set signup_door = p_door
   where id = p_org and signup_door is null and created_at > now() - interval '1 day';
  if not found or p_door <> 'hr' then
    return;
  end if;

  select * into v_business from public.plans where key = 'business' and is_active;
  select * into v_sub from public.subscriptions where organization_id = p_org;
  if v_business.id is null or v_sub.id is null or v_sub.status <> 'trialing' or v_sub.plan_id = v_business.id
     or exists (select 1 from public.subscription_payments sp where sp.organization_id = p_org) then
    return;
  end if;

  v_country := v_sub.billing_country;
  select pr.price_monthly into v_amount
    from public.plan_price_row(v_business.id, v_sub.currency, public.price_list_for_country(v_country)) pr;

  update public.subscriptions
     set plan_id = v_business.id,
         seats = coalesce(v_business.max_users, seats),
         amount = coalesce(v_amount, v_business.price_monthly, amount)
   where id = v_sub.id;

  perform public.log_audit(p_org, 'subscription.trial_plan_hr', 'subscription', v_sub.id,
    'Free trial set to the Business plan (signed up for HR management)');
end;
$$;
revoke all on function public.set_signup_door(uuid, text) from public, anon;
grant execute on function public.set_signup_door(uuid, text) to authenticated;
