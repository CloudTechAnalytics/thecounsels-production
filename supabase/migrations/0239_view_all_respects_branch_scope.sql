-- ============================================================================
-- Migration 0239 — "See every matter" stays inside the person's branches.
--
-- 0209 gave Partner every Managing Partner permission, including
-- matters.view_all, and promised "a partner limited to one branch still only
-- sees that branch". It didn't: the view_all bypass in matter_row_access and
-- my_accessible_matter_ids ignored branch scope, so a Partner limited to
-- New York + London saw every Lagos matter — and, through clients_select's
-- has_matter_access clause, every Lagos client, task, hearing and document.
--
-- Fix: view_all now means "every matter in the branches I can access".
-- Unchanged for the firm owner, platform staff and anyone with
-- organisation-wide access (Managing Partner, Finance, Firm Administrator…),
-- who still see the whole firm. Matters with no branch stay visible, and a
-- matter shared into one of your branches counts as yours.
-- ============================================================================

create or replace function public.matter_row_access(p_org uuid, p_lead_lawyer uuid, p_created_by uuid, p_matter uuid, p_branch_id uuid, p_responsible_partner uuid default null::uuid)
returns boolean
language sql
stable security definer
set search_path to 'public'
as $function$
  select public.has_permission(p_org, 'matters.view')
    and (
      public.is_org_owner(p_org)
      or (
        (
          public.has_permission(p_org, 'matters.view_all')
          or p_lead_lawyer = auth.uid()
          or p_responsible_partner = auth.uid()
          or p_created_by = auth.uid()
          or exists (select 1 from public.matter_assignments ma where ma.matter_id = p_matter and ma.user_id = auth.uid())
        )
        and (
          public.user_has_branch_access(p_org, p_branch_id)
          or exists (
            select 1 from public.matter_branch_shares mbs
            where mbs.matter_id = p_matter and public.user_has_branch_access(p_org, mbs.branch_id)
          )
        )
      )
    );
$function$;

create or replace function public.my_accessible_matter_ids()
returns setof uuid
language sql
stable security definer
set search_path to 'public'
as $function$
  with view_orgs as (select public.my_permission_orgs('matters.view') as org),
  all_orgs as (
    select v.org from view_orgs v
     where public.is_org_owner(v.org) or v.org in (select public.my_permission_orgs('matters.view_all'))
  ),
  -- Firms where the caller sees every matter in every branch.
  wide_orgs as (
    select a.org from all_orgs a
     where public.is_org_owner(a.org)
        or public.is_platform_admin()
        or exists (select 1 from public.memberships m
                    where m.user_id = auth.uid() and m.organization_id = a.org
                      and m.status = 'active' and m.access_scope = 'organization')
  ),
  my_branches as (
    select mb.branch_id
      from public.memberships m
      join public.member_branches mb on mb.membership_id = m.id
     where m.user_id = auth.uid() and m.status = 'active'
  )
  select m.id from public.matters m where m.organization_id in (select org from wide_orgs)
  union
  -- view_all but branch-limited: every matter in their branches.
  select m.id
    from public.matters m
   where m.organization_id in (select org from all_orgs)
     and m.organization_id not in (select org from wide_orgs)
     and (
       m.branch_id is null
       or m.branch_id in (select branch_id from my_branches)
       or exists (select 1 from public.matter_branch_shares mbs
                   where mbs.matter_id = m.id and mbs.branch_id in (select branch_id from my_branches))
     )
  union
  -- Everyone else: matters they lead, are responsible for, created or are
  -- assigned to, where they have access to the matter's branch (or a share).
  select m.id
    from public.matters m
   where m.organization_id in (select org from view_orgs)
     and m.organization_id not in (select org from wide_orgs)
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
$function$;
