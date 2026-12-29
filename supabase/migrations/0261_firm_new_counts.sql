-- 0261 — "New since you last looked" numbers in the firm workspace.
--
-- Finance staff had no way to see that a colleague logged an expense,
-- payment, invoice, trust entry or time. Now Billing (sidebar) and each
-- Billing tab show how many were added by someone else since this person
-- last opened that tab. Opening the tab clears it. Same idea as the Platform
-- Console's numbers (0250), per firm.
--
-- Counts run as the signed-in person (security invoker), so row-level
-- security decides what is counted: nobody is told about entries they
-- can't see. Their own entries are never counted. The first time a tab is
-- checked we start from "now", so nobody gets a wall of old items.

create table if not exists public.firm_nav_seen (
  user_id uuid not null references auth.users(id) on delete cascade,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  nav_key text not null,
  seen_at timestamptz not null default now(),
  primary key (user_id, organization_id, nav_key)
);

alter table public.firm_nav_seen enable row level security;

drop policy if exists firm_nav_seen_own on public.firm_nav_seen;
create policy firm_nav_seen_own on public.firm_nav_seen
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and public.is_org_member(organization_id));

revoke all on public.firm_nav_seen from anon;
grant select, insert, update on public.firm_nav_seen to authenticated;

create or replace function public.firm_nav_keys()
returns setof text
language sql
immutable
as $$
  values ('billing.invoices'), ('billing.payments'), ('billing.trust'), ('billing.expenses'), ('billing.time')
$$;

create or replace function public.firm_nav_counts(p_org uuid)
returns jsonb
language plpgsql
volatile
security invoker
set search_path = public
as $$
declare
  me uuid := auth.uid();
  k text;
  since timestamptz;
  n int;
  result jsonb := '{}'::jsonb;
begin
  if me is null or p_org is null or not public.is_org_member(p_org) then
    return result;
  end if;

  for k in select * from public.firm_nav_keys() loop
    select s.seen_at into since from public.firm_nav_seen s
     where s.user_id = me and s.organization_id = p_org and s.nav_key = k;
    if since is null then
      insert into public.firm_nav_seen (user_id, organization_id, nav_key) values (me, p_org, k)
      on conflict do nothing;
      continue;
    end if;

    n := case k
      when 'billing.invoices' then (select count(*) from public.invoices x where x.organization_id = p_org and x.created_at > since and x.created_by is distinct from me)
      when 'billing.payments' then (select count(*) from public.payments x where x.organization_id = p_org and x.created_at > since and x.created_by is distinct from me)
      when 'billing.trust' then (select count(*) from public.trust_transactions x where x.organization_id = p_org and x.created_at > since and x.created_by is distinct from me)
      when 'billing.expenses' then (select count(*) from public.expenses x where x.organization_id = p_org and x.created_at > since and coalesce(x.created_by, x.user_id) is distinct from me)
      when 'billing.time' then (select count(*) from public.time_entries x where x.organization_id = p_org and x.created_at > since and coalesce(x.created_by, x.user_id) is distinct from me)
      else 0
    end;

    if n > 0 then
      result := result || jsonb_build_object(k, n);
    end if;
  end loop;

  return result;
end;
$$;
revoke all on function public.firm_nav_counts(uuid) from public, anon;
grant execute on function public.firm_nav_counts(uuid) to authenticated;

create or replace function public.firm_nav_mark_seen(p_org uuid, p_key text)
returns void
language plpgsql
security invoker
set search_path = public
as $$
begin
  if auth.uid() is null or not public.is_org_member(p_org) then
    return;
  end if;
  if p_key not in (select * from public.firm_nav_keys()) then
    raise exception 'Unknown page' using errcode = '22023';
  end if;
  insert into public.firm_nav_seen (user_id, organization_id, nav_key, seen_at)
  values (auth.uid(), p_org, p_key, now())
  on conflict (user_id, organization_id, nav_key) do update set seen_at = excluded.seen_at;
end;
$$;
revoke all on function public.firm_nav_mark_seen(uuid, text) from public, anon;
grant execute on function public.firm_nav_mark_seen(uuid, text) to authenticated;

-- Indexes so the counts stay quick as firms grow.
create index if not exists idx_invoices_org_created on public.invoices (organization_id, created_at);
create index if not exists idx_payments_org_created on public.payments (organization_id, created_at);
create index if not exists idx_trust_transactions_org_created on public.trust_transactions (organization_id, created_at);
create index if not exists idx_expenses_org_created on public.expenses (organization_id, created_at);
create index if not exists idx_time_entries_org_created on public.time_entries (organization_id, created_at);

notify pgrst, 'reload schema';
