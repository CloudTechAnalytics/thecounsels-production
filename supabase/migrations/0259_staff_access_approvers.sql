-- 0259 — Who at the firm may let The Counsel staff in, and whether emergency
-- access is allowed at all.
--
-- Before: anyone whose role could manage members (Managing Partner, Partner,
-- Secretary, HR, IT Administrator, Firm Administrator) could grant/deny staff
-- access, and emergency access was always possible.
--
-- Now:
--   1. A permission of its own, support_access.approve ("Approve staff
--      access"), on Managing Partner, IT Administrator and Firm Administrator.
--      Firm owners can always approve. Only these people are told about a
--      request, can grant/deny/end it, and see the firm's access history.
--   2. One approval is enough (unchanged).
--   3. organizations.allow_emergency_access (default true). When a firm turns
--      it off, staff can only ask and wait. Only the firm's approvers can
--      change it; it is audit-logged.
--
-- Platform staff are never firm members, so none of this can be used by staff
-- to let themselves in.

-- ── 1. The permission ───────────────────────────────────────────────────────
insert into public.permissions (key, resource, action, description) values
  ('support_access.approve', 'support_access', 'approve',
   'Let The Counsel staff into the workspace (grant, decline or end staff access) and choose whether emergency access is allowed')
on conflict (key) do nothing;

insert into public.role_permissions (role_id, permission_id)
select r.id, p.id from public.roles r join public.permissions p on p.key = 'support_access.approve'
where r.key in ('managing_partner', 'it_administrator', 'firm_administrator')
on conflict do nothing;

-- Internal: can this firm member approve staff access? (owner, or holds the permission)
create or replace function public.member_can_approve_staff_access(p_org uuid, p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.memberships m
     where m.organization_id = p_org and m.user_id = p_user and m.status = 'active'
       and (m.is_owner = true or public.member_has_permission(p_org, p_user, 'support_access.approve'))
  );
$$;
revoke execute on function public.member_can_approve_staff_access(uuid, uuid) from public, anon, authenticated;

-- For RLS and the app: can *I* approve staff access for this firm?
create or replace function public.i_can_approve_staff_access(p_org uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null and public.member_can_approve_staff_access(p_org, auth.uid());
$$;
revoke execute on function public.i_can_approve_staff_access(uuid) from public, anon;
grant execute on function public.i_can_approve_staff_access(uuid) to authenticated;

-- Only approvers (and platform staff) see a firm's access requests and history.
drop policy if exists "support_sessions_select" on public.support_sessions;
create policy "support_sessions_select" on public.support_sessions
  for select using (public.is_platform_admin() or public.i_can_approve_staff_access(organization_id));

-- Firm approvers can see the name of staff who asked their firm for access.
drop policy if exists profile_select_support_staff on public.profiles;
create policy profile_select_support_staff on public.profiles
  for select using (
    is_platform_admin
    and exists (select 1 from public.support_sessions s
                 where s.admin_id = profiles.id and public.i_can_approve_staff_access(s.organization_id))
  );

-- Names of the people at a firm who can approve (shown on the firm's Staff
-- access tab and to platform staff on the console's access page).
create or replace function public.staff_access_approvers(p_org uuid)
returns table (user_id uuid, full_name text, email text, role_name text, is_owner boolean)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not (public.is_platform_admin() or public.i_can_approve_staff_access(p_org)) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  return query
    select m.user_id, p.full_name::text, p.email::text, r.name::text, m.is_owner
      from public.memberships m
      join public.profiles p on p.id = m.user_id
      left join public.roles r on r.id = m.role_id
     where m.organization_id = p_org and m.status = 'active'
       and public.member_can_approve_staff_access(p_org, m.user_id)
     order by m.is_owner desc, p.full_name;
end;
$$;
revoke execute on function public.staff_access_approvers(uuid) from public, anon;
grant execute on function public.staff_access_approvers(uuid) to authenticated;

-- ── 3. Emergency access switch ─────────────────────────────────────────────
alter table public.organizations
  add column if not exists allow_emergency_access boolean not null default true;

create or replace function public.set_emergency_access(p_org uuid, p_allowed boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_allowed is null then
    raise exception 'Choose on or off';
  end if;
  if not public.i_can_approve_staff_access(p_org) then
    raise exception 'Only your firm''s owners and people who can approve staff access can change this' using errcode = '42501';
  end if;
  update public.organizations set allow_emergency_access = p_allowed where id = p_org;
  perform public.log_audit(p_org,
    case when p_allowed then 'support.emergency_allowed' else 'support.emergency_blocked' end,
    'organization', p_org,
    case when p_allowed then 'Emergency staff access allowed' else 'Emergency staff access turned off' end);
end;
$$;
revoke execute on function public.set_emergency_access(uuid, boolean) from public, anon;
grant execute on function public.set_emergency_access(uuid, boolean) to authenticated;

-- ── Request (staff) — notify the firm's approvers ───────────────────────────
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
       and public.member_can_approve_staff_access(p_org, m.user_id)
  loop
    perform public.notify_user(p_org, recipient, auth.uid(), 'support', 'support.session_requested',
      'support_session', s.id, 'The Counsel support has asked for access to your workspace', 'urgent');
  end loop;

  return s;
end;
$$;

-- ── Grant (firm approver) — 30 min, 2 hours or 1 day ────────────────────────
create or replace function public.grant_support_session(p_id uuid, p_minutes integer default 30)
returns public.support_sessions
language plpgsql
security definer
set search_path = public
as $$
declare
  s public.support_sessions;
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
  if not public.member_can_approve_staff_access(s.organization_id, auth.uid()) then
    raise exception 'Only people at this firm who can approve staff access can grant it' using errcode = '42501';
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

-- ── Deny (firm approver) ────────────────────────────────────────────────────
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
  if not public.member_can_approve_staff_access(org, auth.uid()) then
    raise exception 'Only people at this firm who can approve staff access can decline it' using errcode = '42501';
  end if;

  update public.support_sessions set status = 'denied', denied_at = now() where id = p_id;

  perform public.log_audit(org, 'support.session_denied', 'support_session', p_id, 'Support access denied');
  perform public.notify_user(org, admin, auth.uid(), 'support', 'support.session_denied',
    'support_session', p_id, 'Your support access request was denied', 'warning');
end;
$$;

-- ── End (the staff member who holds it, or a firm approver) ─────────────────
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
    or public.member_can_approve_staff_access(s.organization_id, auth.uid())
  ) then
    raise exception 'Only the staff member or people at this firm who can approve staff access can end it' using errcode = '42501';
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

-- ── Emergency access (staff) — only if the firm allows it ───────────────────
create or replace function public.emergency_support_session(p_org uuid, p_reason text)
returns public.support_sessions
language plpgsql
security definer
set search_path = public
as $$
declare
  s public.support_sessions;
  recipient uuid;
  v_allowed boolean;
begin
  if not public.is_platform_admin() then
    raise exception 'Only platform owners and admins can use emergency access' using errcode = '42501';
  end if;
  if p_reason is null or length(trim(p_reason)) < 20 then
    raise exception 'Explain the emergency in at least 20 characters — the firm will read it';
  end if;
  select allow_emergency_access into v_allowed from public.organizations where id = p_org and deleted_at is null;
  if not found then
    raise exception 'Firm not found';
  end if;
  if not v_allowed then
    raise exception 'This firm has turned off emergency access. Ask for access and wait for them to answer.' using errcode = '42501';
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
       and public.member_can_approve_staff_access(p_org, m.user_id)
  loop
    perform public.notify_user(p_org, recipient, auth.uid(), 'support', 'support.session_emergency',
      'support_session', s.id, 'The Counsel staff opened emergency access to your workspace for 1 hour', 'urgent');
  end loop;

  return s;
end;
$$;
revoke all on function public.emergency_support_session(uuid, text) from public, anon;
grant execute on function public.emergency_support_session(uuid, text) to authenticated;

notify pgrst, 'reload schema';
