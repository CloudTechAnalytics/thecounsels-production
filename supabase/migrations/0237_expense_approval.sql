-- ============================================================================
-- Migration 0237 — Expense approval.
--
-- Every expense is now Pending until someone who bills clients
-- (invoices.manage: Managing Partner, Partners, Finance) approves or rejects
-- it. Rejection needs a reason. Only APPROVED billable expenses can go on an
-- invoice (generate_invoice + a guard trigger enforce it).
--
-- • Nobody approves their own expense — except the firm owner, so a firm
--   with a single approver is never stuck.
-- • Editing an approved/rejected (not yet invoiced) expense sends it back to
--   Pending; resubmit_expense() re-queues a rejected one unchanged.
-- • approval_status can only change through review_expenses() /
--   resubmit_expense() (they set app.expense_review for the transaction).
-- • Existing expenses are marked Approved, so nothing already billed or
--   about to be billed changes.
-- ============================================================================

alter table public.expenses
  add column if not exists approval_status text not null default 'pending'
    check (approval_status in ('pending', 'approved', 'rejected')),
  add column if not exists reviewed_by uuid references public.profiles(id) on delete set null,
  add column if not exists reviewed_at timestamptz,
  add column if not exists review_note text check (review_note is null or length(review_note) <= 1000);

update public.expenses set approval_status = 'approved' where approval_status = 'pending';
create index if not exists idx_expenses_pending on public.expenses (organization_id) where approval_status = 'pending';

create or replace function public.guard_expense_approval()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_review boolean := coalesce(current_setting('app.expense_review', true), '') = 'on';
begin
  if tg_op = 'INSERT' then
    if not v_review then
      new.approval_status := 'pending';
      new.reviewed_by := null; new.reviewed_at := null; new.review_note := null;
    end if;
    return new;
  end if;

  if new.approval_status is distinct from old.approval_status and not v_review then
    raise exception 'Use Approve or Reject to change an expense''s status' using errcode = '42501';
  end if;

  -- A changed expense needs a fresh decision.
  if not v_review and not new.invoiced and old.approval_status <> 'pending'
     and (new.amount, new.description, new.category, new.matter_id, new.expense_date, new.billable)
         is distinct from (old.amount, old.description, old.category, old.matter_id, old.expense_date, old.billable) then
    new.approval_status := 'pending';
    new.reviewed_by := null; new.reviewed_at := null; new.review_note := null;
  end if;

  if new.invoiced and not old.invoiced and new.approval_status <> 'approved' then
    raise exception 'Only approved expenses can be invoiced';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_guard_expense_approval on public.expenses;
create trigger trg_guard_expense_approval
  before insert or update on public.expenses
  for each row execute function public.guard_expense_approval();

-- Approve or reject one or many pending expenses.
create or replace function public.review_expenses(p_ids uuid[], p_approve boolean, p_note text default null)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  e public.expenses;
  v_n integer := 0;
  v_skipped_own integer := 0;
  v_note text := nullif(trim(coalesce(p_note, '')), '');
begin
  if auth.uid() is null then raise exception 'Not signed in' using errcode = '42501'; end if;
  if not p_approve and (v_note is null or length(v_note) < 3) then
    raise exception 'Give a reason for rejecting';
  end if;
  perform set_config('app.expense_review', 'on', true);

  for e in select * from public.expenses where id = any(p_ids) for update loop
    if not public.has_permission(e.organization_id, 'invoices.manage')
       or (e.matter_id is not null and not public.has_matter_access(e.matter_id)) then
      raise exception 'You are not allowed to approve expenses' using errcode = '42501';
    end if;
    if e.approval_status <> 'pending' or e.invoiced then continue; end if;
    if (e.user_id = auth.uid() or e.created_by = auth.uid()) and not public.is_org_owner(e.organization_id) then
      v_skipped_own := v_skipped_own + 1;
      continue;
    end if;

    update public.expenses
       set approval_status = case when p_approve then 'approved' else 'rejected' end,
           reviewed_by = auth.uid(), reviewed_at = now(), review_note = v_note
     where id = e.id;
    v_n := v_n + 1;

    if coalesce(e.user_id, e.created_by) is not null and coalesce(e.user_id, e.created_by) <> auth.uid() then
      perform public.notify_user(e.organization_id, coalesce(e.user_id, e.created_by), auth.uid(), 'billing'::public.notification_category,
        case when p_approve then 'expense.approved' else 'expense.rejected' end, 'expense', e.id,
        case when p_approve then 'Expense approved: ' || e.description
             else 'Expense rejected: ' || e.description || ' — ' || v_note end,
        (case when p_approve then 'info' else 'warning' end)::public.notification_priority);
    end if;
    perform public.log_audit(e.organization_id, case when p_approve then 'expense.approved' else 'expense.rejected' end, 'expense', e.id,
      (case when p_approve then 'Approved expense: ' else 'Rejected expense: ' end) || e.description, jsonb_build_object('amount', e.amount, 'note', v_note));
  end loop;

  perform set_config('app.expense_review', '', true);
  if v_n = 0 and v_skipped_own > 0 then
    raise exception 'You can''t approve your own expense — another approver needs to review it';
  end if;
  return v_n;
end;
$$;
revoke all on function public.review_expenses(uuid[], boolean, text) from public;
grant execute on function public.review_expenses(uuid[], boolean, text) to authenticated;

-- Send a rejected expense back for approval without changing it.
create or replace function public.resubmit_expense(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare e public.expenses;
begin
  select * into e from public.expenses where id = p_id for update;
  if not found or (e.user_id is distinct from auth.uid() and e.created_by is distinct from auth.uid()
                   and not public.has_permission(e.organization_id, 'expenses.manage')) then
    raise exception 'Not permitted' using errcode = '42501';
  end if;
  if e.approval_status <> 'rejected' or e.invoiced then raise exception 'Only a rejected expense can be resubmitted'; end if;
  perform set_config('app.expense_review', 'on', true);
  update public.expenses set approval_status = 'pending', reviewed_by = null, reviewed_at = null, review_note = null where id = p_id;
  perform set_config('app.expense_review', '', true);
end;
$$;
revoke all on function public.resubmit_expense(uuid) from public;
grant execute on function public.resubmit_expense(uuid) to authenticated;

-- generate_invoice: only approved expenses are swept onto an invoice.
CREATE OR REPLACE FUNCTION public.generate_invoice(p_org uuid, p_client uuid, p_matter uuid DEFAULT NULL::uuid, p_due_date date DEFAULT NULL::date, p_tax_rate numeric DEFAULT 0, p_time_entry_ids uuid[] DEFAULT NULL::uuid[], p_expense_ids uuid[] DEFAULT NULL::uuid[], p_manual_items jsonb DEFAULT '[]'::jsonb, p_issue_date date DEFAULT NULL::date)
 RETURNS invoices
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  inv public.invoices;
  item jsonb;
begin
  if not public.has_financial_access(p_org, 'invoices.manage') then
    raise exception 'Not allowed to create invoices' using errcode = '42501';
  end if;

  insert into public.invoices (organization_id, client_id, matter_id, status, issue_date, due_date, tax_rate, created_by)
  values (p_org, p_client, p_matter, 'draft', coalesce(p_issue_date, current_date), p_due_date, coalesce(p_tax_rate, 0), auth.uid())
  returning * into inv;

  -- Time entries -> items.
  insert into public.invoice_items (organization_id, invoice_id, kind, description, quantity, unit, rate, amount)
  select t.organization_id, inv.id, 'time',
         coalesce(t.description, 'Legal services'),
         round(t.minutes / 60.0, 2), 'hrs', t.rate,
         round(t.minutes / 60.0 * t.rate, 2)
  from public.time_entries t
  where t.organization_id = p_org and t.billable and not t.invoiced
    and (
      (p_time_entry_ids is not null and t.id = any(p_time_entry_ids))
      or (p_time_entry_ids is null and (
        p_matter is not null and t.matter_id = p_matter
        or p_matter is null and t.matter_id in (select id from public.matters where client_id = p_client)
      ))
    );

  update public.time_entries t set invoiced = true, invoice_id = inv.id
  where t.organization_id = p_org and t.billable and not t.invoiced
    and (
      (p_time_entry_ids is not null and t.id = any(p_time_entry_ids))
      or (p_time_entry_ids is null and (
        p_matter is not null and t.matter_id = p_matter
        or p_matter is null and t.matter_id in (select id from public.matters where client_id = p_client)
      ))
    );

  -- Expenses -> items.
  insert into public.invoice_items (organization_id, invoice_id, kind, description, quantity, unit, rate, amount)
  select e.organization_id, inv.id, 'expense', coalesce(e.description, 'Expense'), 1, null, e.amount, e.amount
  from public.expenses e
  where e.organization_id = p_org and e.billable and not e.invoiced and e.approval_status = 'approved'
    and (
      (p_expense_ids is not null and e.id = any(p_expense_ids))
      or (p_expense_ids is null and (
        p_matter is not null and e.matter_id = p_matter
        or p_matter is null and e.matter_id in (select id from public.matters where client_id = p_client)
      ))
    );

  update public.expenses e set invoiced = true, invoice_id = inv.id
  where e.organization_id = p_org and e.billable and not e.invoiced and e.approval_status = 'approved'
    and (
      (p_expense_ids is not null and e.id = any(p_expense_ids))
      or (p_expense_ids is null and (
        p_matter is not null and e.matter_id = p_matter
        or p_matter is null and e.matter_id in (select id from public.matters where client_id = p_client)
      ))
    );

  -- Manual lines (Professional Fee / Retainer / Other Charge).
  if p_manual_items is not null then
    for item in select * from jsonb_array_elements(p_manual_items)
    loop
      insert into public.invoice_items (organization_id, invoice_id, kind, description, quantity, unit, rate, amount)
      values (
        p_org, inv.id,
        coalesce(nullif(item->>'kind', ''), 'manual'),
        coalesce(nullif(item->>'description', ''), 'Charge'),
        coalesce((item->>'quantity')::numeric, 1),
        nullif(item->>'unit', ''),
        coalesce((item->>'rate')::numeric, (item->>'amount')::numeric, 0),
        coalesce((item->>'amount')::numeric, coalesce((item->>'quantity')::numeric, 1) * coalesce((item->>'rate')::numeric, 0))
      );
    end loop;
  end if;

  select * into inv from public.invoices where id = inv.id;

  perform public.log_audit(p_org, 'invoice.created', 'invoice', inv.id, 'Generated ' || inv.invoice_number);
  return inv;
end;
$function$;
