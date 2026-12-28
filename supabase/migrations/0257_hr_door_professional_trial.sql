-- ============================================================================
-- 0257 — HR-door trials stay on the normal trial plan (Professional).
--
-- 0256 moved a firm that signed up through the HR door onto a Business trial.
-- The owner decided (2026-12-28) HR-door firms trial on Professional like
-- everyone else: Professional already has basic HR (employees, reporting
-- lines, leave, onboarding, HR documents, HR requests). set_signup_door now
-- only records the door. Firms already moved to Business are left as they are.
-- ============================================================================
create or replace function public.set_signup_door(p_org uuid, p_door text)
returns void
language plpgsql
security definer
set search_path = public
as $$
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
end;
$$;
revoke all on function public.set_signup_door(uuid, text) from public, anon;
grant execute on function public.set_signup_door(uuid, text) to authenticated;
