-- ============================================================================
-- 0255 — Platform staff can't see firm data without the firm's permission.
--
-- Before: is_platform_admin() was a blanket bypass inside has_permission,
-- is_org_member, is_org_admin, is_org_owner, … so any owner/admin on the
-- CloudTech console could read every firm's matters, clients, documents,
-- HR and finance records at any time.
--
-- After: staff reach a firm's data ONLY through a support session that is
--   * granted by the firm's own owner / members.manage admin (30 min, 2 hours
--     or 1 day — the firm picks), or
--   * an emergency session the staff member opens with a written reason
--     (1 hour, firm admins notified + emailed at once, recorded for good).
-- When the session ends or runs out, access stops.
--
-- Even inside a session staff never get access-control powers
-- (members.manage, roles.manage, organization.manage, branches.manage, and
-- is_org_admin / is_org_owner stay false) — so they can't add themselves to
-- the firm, invite anyone, change roles or download a data export.
--
-- Console metadata (firm list, plan, members list, support tickets, platform
-- audit) keeps working through the existing platform_can(...) policies.
-- ============================================================================

-- ── Session columns ─────────────────────────────────────────────────────────
alter table public.support_sessions
  add column if not exists emergency boolean not null default false,
  add column if not exists duration_minutes integer;

-- ── The one check every helper uses ─────────────────────────────────────────
create or replace function public.staff_session_org(p_org uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_platform_admin()
     and exists (
       select 1 from public.support_sessions s
        where s.organization_id = p_org
          and s.admin_id = auth.uid()
          and s.status = 'active'
          and s.ended_at is null
          and s.expires_at > now()
     );
$$;
grant execute on function public.staff_session_org(uuid) to authenticated;

-- public.member_has_permission(p_org, p_user, p_perm) (0174) checks a firm
-- member's OWN permission — used below to pick who to notify / who may grant.

-- ── Core helpers: bypass replaced by "has a live session for THIS firm" ─────
create or replace function public.has_permission(org uuid, perm text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
        select 1
        from public.memberships m
        join public.role_permissions rp on rp.role_id = m.role_id
        join public.permissions p on p.id = rp.permission_id
        where m.user_id = auth.uid()
          and m.organization_id = org
          and m.status = 'active'
          and p.key = perm
      )
      or (perm not in ('members.manage', 'roles.manage', 'organization.manage', 'branches.manage')
          and public.staff_session_org(org));
$$;

create or replace function public.has_financial_access(p_org uuid, p_perm text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.has_permission(p_org, p_perm);
$$;

create or replace function public.is_org_member(org uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
        select 1
        from public.memberships m
        where m.user_id = auth.uid()
          and m.organization_id = org
          and m.status = 'active'
      )
      or public.staff_session_org(org);
$$;

-- Admin / owner: firm people only — never staff, even in a session.
create or replace function public.is_org_admin(org uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
        select 1
        from public.memberships m
        where m.user_id = auth.uid()
          and m.organization_id = org
          and m.status = 'active'
          and m.is_owner = true
      )
      or public.has_permission(org, 'members.manage');
$$;

create or replace function public.is_org_owner(p_org uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
      select 1 from public.memberships m
      where m.user_id = auth.uid() and m.organization_id = p_org and m.status = 'active' and m.is_owner = true
    );
$$;

create or replace function public.is_partner_or_above(org uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.member_rank(org) <= 20, false) or public.staff_session_org(org);
$$;

create or replace function public.user_has_branch_access(p_org uuid, p_branch_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    p_branch_id is null
    or exists (
      select 1 from public.memberships m
      where m.user_id = auth.uid() and m.organization_id = p_org and m.status = 'active' and m.access_scope = 'organization'
    )
    or exists (
      select 1
      from public.memberships m
      join public.member_branches mb on mb.membership_id = m.id
      where m.user_id = auth.uid() and m.organization_id = p_org and m.status = 'active' and mb.branch_id = p_branch_id
    )
    or public.staff_session_org(p_org);
$$;

create or replace function public.user_is_firm_wide(p_org uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.memberships m
    where m.organization_id = p_org and m.user_id = auth.uid() and m.status = 'active' and m.access_scope = 'organization'
  ) or public.staff_session_org(p_org);
$$;

-- Firms where the caller holds p_perm — plus, for staff, firms with a live session.
create or replace function public.my_permission_orgs(p_perm text)
returns setof uuid
language sql
stable
security definer
set search_path = public
as $$
  select s.organization_id
    from public.support_sessions s
   where public.is_platform_admin()
     and p_perm not in ('members.manage', 'roles.manage', 'organization.manage', 'branches.manage')
     and s.admin_id = auth.uid() and s.status = 'active' and s.ended_at is null and s.expires_at > now()
  union
  select m.organization_id
    from public.memberships m
    join public.role_permissions rp on rp.role_id = m.role_id
    join public.permissions p on p.id = rp.permission_id
   where m.user_id = auth.uid() and m.status = 'active' and p.key = p_perm;
$$;

create or replace function public.my_financial_orgs(p_perm text)
returns setof uuid
language sql
stable
security definer
set search_path = public
as $$
  select public.my_permission_orgs(p_perm);
$$;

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
  ),
  -- Firms where the caller sees every matter in every branch.
  wide_orgs as (
    select a.org from all_orgs a
     where public.is_org_owner(a.org)
        or public.staff_session_org(a.org)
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
$$;

-- ── Data exports: firm admins only (no staff bypass, no session) ────────────
drop policy if exists data_export_requests_select on public.data_export_requests;
create policy data_export_requests_select on public.data_export_requests
  for select using (public.has_permission(organization_id, 'organization.manage'));

drop policy if exists data_exports_select on storage.objects;
create policy data_exports_select on storage.objects
  for select using (
    bucket_id = 'data-exports'
    and public.has_permission(((storage.foldername(name))[1])::uuid, 'organization.manage')
  );

-- ── Request (staff) — notify each firm admin by THEIR OWN permission ────────
create or replace function public.request_support_session(p_org uuid, p_reason text)
returns public.support_sessions
language plpgsql
security definer
set search_path = public
as $$
declare
  s public.support_sessions;
  recipient uuid;
begin
  if not public.is_platform_admin() then
    raise exception 'Only platform staff can request a support session' using errcode = '42501';
  end if;
  if p_reason is null or length(trim(p_reason)) < 5 then
    raise exception 'A reason is required';
  end if;
  if exists (select 1 from public.support_sessions
              where organization_id = p_org and admin_id = auth.uid()
                and (status = 'pending' or (status = 'active' and ended_at is null and expires_at > now()))) then
    raise exception 'You already have a request or session open for this firm';
  end if;

  insert into public.support_sessions (organization_id, admin_id, reason, status, expires_at)
  values (p_org, auth.uid(), trim(p_reason), 'pending', now())
  returning * into s;

  perform public.log_audit(p_org, 'support.session_requested', 'support_session', s.id,
    'Support access requested', jsonb_build_object('reason', trim(p_reason)));

  for recipient in
    select m.user_id from public.memberships m
     where m.organization_id = p_org and m.status = 'active'
       and (m.is_owner = true or public.member_has_permission(p_org, m.user_id, 'members.manage'))
  loop
    perform public.notify_user(p_org, recipient, auth.uid(), 'support', 'support.session_requested',
      'support_session', s.id, 'The Counsel support has asked for access to your workspace', 'urgent');
  end loop;

  return s;
end;
$$;

-- ── Grant (firm admin) — the firm picks 30 min, 2 hours or 1 day ────────────
drop function if exists public.grant_support_session(uuid);
create or replace function public.grant_support_session(p_id uuid, p_minutes integer default 30)
returns public.support_sessions
language plpgsql
security definer
set search_path = public
as $$
declare
  s public.support_sessions;
  is_firm_admin boolean;
  v_label text;
begin
  if p_minutes not in (30, 120, 1440) then
    raise exception 'Choose 30 minutes, 2 hours or 1 day';
  end if;

  select * into s from public.support_sessions where id = p_id;
  if s.id is null then
    raise exception 'Support session not found';
  end if;
  if s.status <> 'pending' then
    raise exception 'This request is no longer pending';
  end if;

  select exists (
    select 1 from public.memberships m
    where m.user_id = auth.uid() and m.organization_id = s.organization_id and m.status = 'active'
      and (m.is_owner = true or public.member_has_permission(s.organization_id, auth.uid(), 'members.manage'))
  ) into is_firm_admin;
  if not is_firm_admin then
    raise exception 'Only this firm''s own admins can grant support access' using errcode = '42501';
  end if;

  v_label := case p_minutes when 30 then '30 minutes' when 120 then '2 hours' else '1 day' end;

  update public.support_sessions
    set status = 'active', granted_by = auth.uid(), granted_at = now(),
        started_at = now(), expires_at = now() + make_interval(mins => p_minutes),
        duration_minutes = p_minutes
    where id = p_id
    returning * into s;

  perform public.log_audit(s.organization_id, 'support.session_granted', 'support_session', s.id,
    'Support access granted for ' || v_label, jsonb_build_object('minutes', p_minutes));
  perform public.notify_user(s.organization_id, s.admin_id, auth.uid(), 'support', 'support.session_granted',
    'support_session', s.id, 'Your support access request was granted for ' || v_label, 'info');

  return s;
end;
$$;
grant execute on function public.grant_support_session(uuid, integer) to authenticated;

-- ── Deny (firm admin) ───────────────────────────────────────────────────────
create or replace function public.deny_support_session(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  org uuid;
  admin uuid;
begin
  select organization_id, admin_id into org, admin
    from public.support_sessions where id = p_id and status = 'pending';
  if org is null then
    raise exception 'Support session not found or no longer pending';
  end if;

  if not exists (
    select 1 from public.memberships m
    where m.user_id = auth.uid() and m.organization_id = org and m.status = 'active'
      and (m.is_owner = true or public.member_has_permission(org, auth.uid(), 'members.manage'))
  ) then
    raise exception 'Only this firm''s own admins can deny support access' using errcode = '42501';
  end if;

  update public.support_sessions set status = 'denied', denied_at = now() where id = p_id;

  perform public.log_audit(org, 'support.session_denied', 'support_session', p_id, 'Support access denied');
  perform public.notify_user(org, admin, auth.uid(), 'support', 'support.session_denied',
    'support_session', p_id, 'Your support access request was denied', 'warning');
end;
$$;

-- ── End (the staff member who holds it, or a firm admin) ────────────────────
create or replace function public.end_support_session(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  s public.support_sessions;
begin
  select * into s from public.support_sessions where id = p_id and status in ('active', 'pending');
  if s.id is null then
    return;
  end if;

  if not (
    (public.is_platform_admin() and s.admin_id = auth.uid())
    or exists (
      select 1 from public.memberships m
      where m.user_id = auth.uid() and m.organization_id = s.organization_id and m.status = 'active'
        and (m.is_owner = true or public.member_has_permission(s.organization_id, auth.uid(), 'members.manage'))
    )
  ) then
    raise exception 'Only the staff member or this firm''s own admins can end a support session' using errcode = '42501';
  end if;

  update public.support_sessions
     set ended_at = now(),
         status = case when status = 'pending' then 'denied'::public.support_session_status else 'ended'::public.support_session_status end,
         denied_at = case when status = 'pending' then now() else denied_at end
   where id = p_id;
  perform public.log_audit(s.organization_id,
    case when s.status = 'pending' then 'support.session_cancelled' else 'support.session_ended' end,
    'support_session', p_id,
    case when s.status = 'pending' then 'Support access request withdrawn' else 'Support session ended' end);
end;
$$;

-- ── Emergency access (staff) — reason required, 1 hour, firm told at once ───
create or replace function public.emergency_support_session(p_org uuid, p_reason text)
returns public.support_sessions
language plpgsql
security definer
set search_path = public
as $$
declare
  s public.support_sessions;
  recipient uuid;
begin
  if not public.is_platform_admin() then
    raise exception 'Only platform owners and admins can use emergency access' using errcode = '42501';
  end if;
  if p_reason is null or length(trim(p_reason)) < 20 then
    raise exception 'Explain the emergency in at least 20 characters — the firm will read it';
  end if;
  if not exists (select 1 from public.organizations where id = p_org and deleted_at is null) then
    raise exception 'Firm not found';
  end if;
  if exists (select 1 from public.support_sessions
              where organization_id = p_org and admin_id = auth.uid()
                and status = 'active' and ended_at is null and expires_at > now()) then
    raise exception 'You already have an open session for this firm';
  end if;

  -- A pending ordinary request is superseded by the emergency session.
  update public.support_sessions set status = 'denied', denied_at = now(), ended_at = now()
   where organization_id = p_org and admin_id = auth.uid() and status = 'pending';

  insert into public.support_sessions
    (organization_id, admin_id, reason, status, emergency, started_at, granted_at, expires_at, duration_minutes)
  values (p_org, auth.uid(), trim(p_reason), 'active', true, now(), now(), now() + interval '1 hour', 60)
  returning * into s;

  perform public.log_audit(p_org, 'support.session_emergency', 'support_session', s.id,
    'Emergency staff access opened for 1 hour', jsonb_build_object('reason', trim(p_reason)));

  for recipient in
    select m.user_id from public.memberships m
     where m.organization_id = p_org and m.status = 'active'
       and (m.is_owner = true or public.member_has_permission(p_org, m.user_id, 'members.manage'))
  loop
    perform public.notify_user(p_org, recipient, auth.uid(), 'support', 'support.session_emergency',
      'support_session', s.id, 'The Counsel staff opened emergency access to your workspace for 1 hour', 'urgent');
  end loop;

  return s;
end;
$$;
revoke all on function public.emergency_support_session(uuid, text) from public, anon;
grant execute on function public.emergency_support_session(uuid, text) to authenticated;

-- ── Email support-access notices to firm admins, whatever their settings ────
create or replace function public.email_notification()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_on boolean;
  v_key text;
  v_url text;
  v_log uuid;
  v_security boolean := new.action ~ '^support\.session_(requested|emergency)$';
begin
  if new.action !~ '^(funds|leave|hr_request|inventory|expense|payroll|onboarding)\.' and not v_security then
    return new;
  end if;

  begin
    if not v_security then
      select email_enabled into v_on from public.notification_preferences where user_id = new.user_id;
      if not coalesce(v_on, false) then return new; end if;
    end if;

    insert into public.notification_log (organization_id, user_id, actor_id, notification_type, channel, status, notification_id)
    values (new.organization_id, new.user_id, new.actor_id, new.action, 'EMAIL', 'PENDING', new.id)
    returning id into v_log;

    select decrypted_secret into v_key from vault.decrypted_secrets where name = 'service_role_key' limit 1;
    select decrypted_secret into v_url from vault.decrypted_secrets where name = 'project_url' limit 1;
    if v_key is null or v_url is null then
      update public.notification_log set status = 'FAILED', failure_reason = 'Email is not configured (Vault secrets missing).' where id = v_log;
      return new;
    end if;

    perform net.http_post(
      url := v_url || '/functions/v1/send-notification-email',
      headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_key),
      body := jsonb_build_object('notification_log_id', v_log)
    );
  exception when others then
    raise warning 'email_notification failed for %: %', new.id, sqlerrm;
  end;
  return new;
end;
$$;
revoke all on function public.email_notification() from public, anon, authenticated;

-- ── Firm admins can see the name of staff who asked their firm for access ───
drop policy if exists profile_select_support_staff on public.profiles;
create policy profile_select_support_staff on public.profiles
  for select using (
    is_platform_admin
    and exists (select 1 from public.support_sessions s
                 where s.admin_id = profiles.id and public.is_org_admin(s.organization_id))
  );
