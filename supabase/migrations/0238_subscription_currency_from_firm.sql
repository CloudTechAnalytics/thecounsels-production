-- ============================================================================
-- Migration 0238 — A new firm's subscription is in the firm's own currency.
--
-- Sign-up inserted subscriptions without a currency, so the column default
-- (NGN) applied to every firm: a US firm on trial saw naira prices on its
-- plan summary, upgrade dialog and trial-expired page. Now, when a
-- subscription is created in the default NGN, it takes the firm's currency
-- (organizations.settings->>'currency') if that plan has a price in it.
-- Non-NGN firms pay by bank transfer (the app already routes them there).
--
-- Backfill: trials (no amount paid yet) whose currency differs from their
-- firm's and that have a price in the firm's currency.
-- ============================================================================

create or replace function public.subscriptions_currency_from_firm()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare v_cur text;
begin
  if new.currency is distinct from 'NGN' then return new; end if;
  select upper(nullif(settings->>'currency', '')) into v_cur from public.organizations where id = new.organization_id;
  if v_cur is not null and v_cur <> 'NGN'
     and exists (select 1 from public.plan_prices where plan_id = new.plan_id and currency = v_cur) then
    new.currency := v_cur;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_subscriptions_currency_from_firm on public.subscriptions;
create trigger trg_subscriptions_currency_from_firm
  before insert on public.subscriptions
  for each row execute function public.subscriptions_currency_from_firm();

update public.subscriptions s
   set currency = o.settings->>'currency'
  from public.organizations o
 where o.id = s.organization_id
   and s.status = 'trialing' and s.amount is null
   and coalesce(o.settings->>'currency', 'NGN') <> s.currency
   and exists (select 1 from public.plan_prices pp where pp.plan_id = s.plan_id and pp.currency = o.settings->>'currency');
