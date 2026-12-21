-- ============================================================================
-- Migration 0241 — Monthly report remarks are saved to the account.
--
-- Remarks on the Monthly Report page lived only in the browser they were
-- typed in. They now live here: one row per person per month. Only the
-- person writes their own; they and the people who can run reports on staff
-- (matters.view_all / hr.view_reports, within their branches) can read them,
-- so a manager producing a lawyer's report gets the lawyer's own remarks.
-- ============================================================================

create table if not exists public.monthly_report_remarks (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  remarks text not null default '' check (length(remarks) <= 20000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, user_id, month)
);

alter table public.monthly_report_remarks enable row level security;

drop policy if exists "report_remarks_select" on public.monthly_report_remarks;
create policy "report_remarks_select" on public.monthly_report_remarks
  for select using (
    user_id = (select auth.uid())
    or (
      (organization_id in (select public.my_permission_orgs('matters.view_all'))
        or organization_id in (select public.my_permission_orgs('hr.view_reports')))
      and public.user_has_branch_access(organization_id, public.employee_branch(organization_id, user_id))
    )
  );

drop policy if exists "report_remarks_insert" on public.monthly_report_remarks;
create policy "report_remarks_insert" on public.monthly_report_remarks
  for insert with check (
    user_id = (select auth.uid())
    and organization_id in (select public.my_permission_orgs('matters.view'))
  );

drop policy if exists "report_remarks_update" on public.monthly_report_remarks;
create policy "report_remarks_update" on public.monthly_report_remarks
  for update using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and organization_id in (select public.my_permission_orgs('matters.view')));

create or replace function public.touch_monthly_report_remarks()
returns trigger language plpgsql set search_path to 'public' as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists monthly_report_remarks_touch on public.monthly_report_remarks;
create trigger monthly_report_remarks_touch before update on public.monthly_report_remarks
  for each row execute function public.touch_monthly_report_remarks();

grant select, insert, update on public.monthly_report_remarks to authenticated;
grant all on public.monthly_report_remarks to service_role;
