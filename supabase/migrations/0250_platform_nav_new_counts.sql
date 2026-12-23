-- 0250 — Platform Console sidebar: "new since you last looked" numbers.
--
-- Each platform staff member sees a small number next to a sidebar page
-- (Organizations, Lead Pipeline, Billing & Payments…) when someone else has
-- added something there since they last opened that page. Opening the page
-- clears it. Your own actions are never counted.
--
-- platform_nav_seen remembers, per person and per page, when they last opened
-- it. The first time a page is checked we start from "now", so nobody gets a
-- wall of old items.

create table if not exists public.platform_nav_seen (
  user_id uuid not null references auth.users(id) on delete cascade,
  nav_key text not null,
  seen_at timestamptz not null default now(),
  primary key (user_id, nav_key)
);

alter table public.platform_nav_seen enable row level security;

drop policy if exists platform_nav_seen_own on public.platform_nav_seen;
create policy platform_nav_seen_own on public.platform_nav_seen
  for select to authenticated using (user_id = auth.uid());

revoke all on public.platform_nav_seen from anon;
grant select on public.platform_nav_seen to authenticated;

-- ── Which pages have numbers, and who may see them ────────────────────────
-- key → area (null = owner / administrator only, like the sidebar).
create or replace function public.platform_nav_keys()
returns table (nav_key text, area text)
language sql
immutable
as $$
  values
    ('organizations', 'organizations'),
    ('organization-users', 'organizations'),
    ('subscriptions', 'subscriptions'),
    ('billing', 'billing'),
    ('pipeline', 'growth'),
    ('firms', 'growth'),
    ('calls', 'growth'),
    ('sequences', 'growth'),
    ('campaigns', 'growth'),
    ('demos', 'growth'),
    ('knowledge', 'growth'),
    ('partners', null),
    ('audit', 'audit'),
    ('errors', 'errors')
$$;

-- ── Counts ───────────────────────────────────────────────────────────────
create or replace function public.platform_nav_counts()
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  k record;
  since timestamptz;
  n int;
  result jsonb := '{}'::jsonb;
begin
  if me is null or not public.is_platform_staff() then
    return result;
  end if;

  for k in select * from public.platform_nav_keys() loop
    if k.area is null then
      if not growth.can_admin() then continue; end if;
    elsif not public.platform_can(k.area) then
      continue;
    end if;

    select s.seen_at into since from public.platform_nav_seen s where s.user_id = me and s.nav_key = k.nav_key;
    if since is null then
      insert into public.platform_nav_seen (user_id, nav_key) values (me, k.nav_key) on conflict do nothing;
      continue;
    end if;

    n := case k.nav_key
      when 'organizations' then (select count(*) from public.organizations o where o.created_at > since)
      when 'organization-users' then (select count(*) from public.memberships m where m.created_at > since and m.user_id is distinct from me)
      when 'subscriptions' then (select count(*) from public.subscriptions s where s.updated_at > since)
      when 'billing' then (select count(*) from public.subscription_payments p where p.created_at > since and p.created_by is distinct from me)
      when 'pipeline' then (select count(*) from growth.leads l where l.created_at > since and l.created_by is distinct from me)
      when 'firms' then (select count(*) from growth.firms f where f.created_at > since and f.created_by is distinct from me)
                      + (select count(*) from growth.contacts c where c.created_at > since and c.created_by is distinct from me)
      when 'calls' then (select count(*) from growth.activities a where a.type = 'call' and a.created_at > since and a.actor_id is distinct from me)
      when 'sequences' then (select count(*) from growth.sequences q where q.created_at > since and q.created_by is distinct from me)
      when 'campaigns' then (select count(*) from growth.campaigns c where c.created_at > since and c.created_by is distinct from me)
      when 'demos' then (select count(*) from growth.demo_bookings d where d.created_at > since and d.created_by is distinct from me)
      when 'knowledge' then (select count(*) from growth.knowledge_documents d where d.created_at > since and d.created_by is distinct from me)
      when 'partners' then (select count(*) from growth.partners p where p.created_at > since and p.created_by is distinct from me)
                         + (select count(*) from growth.referrals r where r.created_at > since and r.created_by is distinct from me)
      when 'audit' then (select count(*) from public.audit_logs a where a.created_at > since and a.actor_id is distinct from me)
      when 'errors' then (select count(*) from public.client_error_logs e where e.created_at > since)
      else 0
    end;

    if n > 0 then
      result := result || jsonb_build_object(k.nav_key, n);
    end if;
  end loop;

  return result;
end;
$$;

revoke all on function public.platform_nav_counts() from public, anon;
grant execute on function public.platform_nav_counts() to authenticated;

-- ── Opening a page clears its number ─────────────────────────────────────
create or replace function public.platform_nav_mark_seen(p_key text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not public.is_platform_staff() then
    return;
  end if;
  if not exists (select 1 from public.platform_nav_keys() k where k.nav_key = p_key) then
    raise exception 'Unknown page' using errcode = '22023';
  end if;
  insert into public.platform_nav_seen (user_id, nav_key, seen_at)
  values (auth.uid(), p_key, now())
  on conflict (user_id, nav_key) do update set seen_at = excluded.seen_at;
end;
$$;

revoke all on function public.platform_nav_mark_seen(text) from public, anon;
grant execute on function public.platform_nav_mark_seen(text) to authenticated;

notify pgrst, 'reload schema';
