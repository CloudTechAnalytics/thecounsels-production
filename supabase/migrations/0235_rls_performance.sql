-- ============================================================================
-- Migration 0235 — Row-level security that scales.
--
-- Load test (2026-12-16, testing, 10 firms x a year of data: 100k time
-- entries, 10k matters, 200k audit rows): the SELECT policies on matters,
-- invoices, time_entries, tasks and audit_logs called permission functions
-- (has_permission, has_matter_access, matter_row_access, has_task_access,
-- is_org_admin) once PER ROW. An associate opening Time entries waited 28 s,
-- the audit log 25 s and tasks 15 s — past the 8 s limit signed-in users get,
-- so those screens would fail.
--
-- Fix: work out the caller's access ONCE per query and filter against it.
--   my_permission_orgs(perm)        orgs where has_permission(org, perm)
--   my_financial_orgs(perm)         orgs where has_financial_access(org, perm)
--   my_accessible_matter_ids()      matters where matter_row_access(...) is true
-- Each is a set-based copy of the original per-row logic, so who can see
-- what is unchanged (verified by before/after visibility counts per user and
-- the firm isolation tests). The original functions are untouched and still
-- used everywhere else.
-- ============================================================================

-- Orgs where the caller holds a permission (same rule as has_permission).
create or replace function public.my_permission_orgs(p_perm text)
returns setof uuid
language sql
stable
security definer
set search_path = public
as $$
  select o.id from public.organizations o where public.is_platform_admin()
  union
  select m.organization_id
    from public.memberships m
    join public.role_permissions rp on rp.role_id = m.role_id
    join public.permissions p on p.id = rp.permission_id
   where m.user_id = auth.uid() and m.status = 'active' and p.key = p_perm;
$$;

-- Orgs where the caller has financial access (same rule as has_financial_access).
create or replace function public.my_financial_orgs(p_perm text)
returns setof uuid
language sql
stable
security definer
set search_path = public
as $$
  select s.organization_id
    from public.support_sessions s
   where public.is_platform_admin() and s.admin_id = auth.uid() and s.ended_at is null and s.expires_at > now()
  union
  select m.organization_id
    from public.memberships m
    join public.role_permissions rp on rp.role_id = m.role_id
    join public.permissions p on p.id = rp.permission_id
   where not public.is_platform_admin() and m.user_id = auth.uid() and m.status = 'active' and p.key = p_perm;
$$;

-- Matters the caller may see (same rule as matter_row_access).
create or replace function public.my_accessible_matter_ids()
returns setof uuid
language sql
stable
security definer
set search_path = public
as $$
  with view_orgs as (select public.my_permission_orgs('matters.view') as org),
  all_orgs as (
    select v.org from view_orgs v
     where public.is_org_owner(v.org) or v.org in (select public.my_permission_orgs('matters.view_all'))
  )
  -- Firms where the caller sees every matter.
  select m.id from public.matters m where m.organization_id in (select org from all_orgs)
  union
  -- Elsewhere: matters they lead, are responsible for, created or are assigned
  -- to, and only where they have access to the matter's branch (or a share).
  select m.id
    from public.matters m
   where m.organization_id in (select org from view_orgs)
     and m.organization_id not in (select org from all_orgs)
     and (
       m.lead_lawyer_id = auth.uid()
       or m.responsible_partner_id = auth.uid()
       or m.created_by = auth.uid()
       or exists (select 1 from public.matter_assignments ma where ma.matter_id = m.id and ma.user_id = auth.uid())
     )
     and (
       public.user_has_branch_access(m.organization_id, m.branch_id)
       or exists (
         select 1 from public.matter_branch_shares mbs
          where mbs.matter_id = m.id and public.user_has_branch_access(m.organization_id, mbs.branch_id)
       )
     );
$$;

-- Orgs whose audit log the caller may read (is_org_admin or audit.read).
create or replace function public.my_audit_orgs()
returns setof uuid
language sql
stable
security definer
set search_path = public
as $$
  select public.my_permission_orgs('audit.read')
  union
  select public.my_permission_orgs('members.manage')
  union
  select m.organization_id from public.memberships m
   where m.user_id = auth.uid() and m.status = 'active' and m.is_owner = true;
$$;

revoke all on function public.my_permission_orgs(text) from public, anon;
revoke all on function public.my_financial_orgs(text) from public, anon;
revoke all on function public.my_accessible_matter_ids() from public, anon;
revoke all on function public.my_audit_orgs() from public, anon;
grant execute on function public.my_permission_orgs(text) to authenticated, service_role;
grant execute on function public.my_financial_orgs(text) to authenticated, service_role;
grant execute on function public.my_accessible_matter_ids() to authenticated, service_role;
grant execute on function public.my_audit_orgs() to authenticated, service_role;

-- ── Policies: same conditions, evaluated once per query ────────────────────
drop policy if exists "matters_select" on public.matters;
create policy "matters_select" on public.matters
  for select using (id in (select public.my_accessible_matter_ids()));

drop policy if exists "invoices_select" on public.invoices;
create policy "invoices_select" on public.invoices
  for select using (
    (matter_id is not null
       and matter_id in (select public.my_accessible_matter_ids())
       and organization_id in (select public.my_financial_orgs('billing.view')))
    or (matter_id is null and organization_id in (select public.my_financial_orgs('reports.financial')))
  );

-- FOR ALL also applies to SELECT, so it must be fast too. Same USING and
-- WITH CHECK conditions as before.
drop policy if exists "invoices_write" on public.invoices;
create policy "invoices_write" on public.invoices
  for all
  using (
    organization_id in (select public.my_financial_orgs('invoices.manage'))
    and (matter_id is null or matter_id in (select public.my_accessible_matter_ids()))
  )
  with check (
    organization_id in (select public.my_financial_orgs('invoices.manage'))
    and (matter_id is null or matter_id in (select public.my_accessible_matter_ids()))
  );

drop policy if exists "time_entries_select" on public.time_entries;
create policy "time_entries_select" on public.time_entries
  for select using (
    user_id = (select auth.uid())
    or (matter_id is not null
          and matter_id in (select public.my_accessible_matter_ids())
          and (organization_id in (select public.my_permission_orgs('invoices.manage'))
               or organization_id in (select public.my_permission_orgs('reports.financial'))))
    or (matter_id is null and organization_id in (select public.my_permission_orgs('reports.financial')))
  );

drop policy if exists "tasks_select" on public.tasks;
create policy "tasks_select" on public.tasks
  for select using (
    (organization_id in (select public.my_permission_orgs('tasks.view'))
      and ((matter_id is not null and matter_id in (select public.my_accessible_matter_ids()))
           or (matter_id is null and (branch_id is null or public.user_has_branch_access(organization_id, branch_id)))))
    or assignee_id = (select auth.uid())
    or created_by = (select auth.uid())
  );

drop policy if exists "audit_select" on public.audit_logs;
create policy "audit_select" on public.audit_logs
  for select using (
    ((select public.is_platform_admin())
      and (is_platform_action or exists (
        select 1 from public.support_sessions ss
         where ss.organization_id = audit_logs.organization_id and ss.admin_id = (select auth.uid())
           and ss.ended_at is null and ss.expires_at > now())))
    or ((not (select public.is_platform_admin()))
      and not is_platform_action
      and (actor_id = (select auth.uid()) or organization_id in (select public.my_audit_orgs())))
  );
