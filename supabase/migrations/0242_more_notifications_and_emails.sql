-- ============================================================================
-- Migration 0242 — Tell people when something lands in their area, and email
-- the finance/HR requests.
--
-- 1. New client → everyone who can see that client (clients.view + branch)
--    gets a notification (the "Clients" menu item shows a count until opened).
-- 2. Expense submitted (or sent back to Pending after an edit) → everyone who
--    approves expenses (invoices.manage: MP, partners, finance) for that branch.
-- 3. Email: any finance/HR request or decision notification (fund requests,
--    retirements, reimbursements, leave, HR requests, inventory, payroll,
--    onboarding, expenses) is also emailed, if the person has email
--    notifications on. Sent by the send-notification-email Edge Function via
--    pg_net, logged in notification_log like task/hearing emails. Email
--    trouble never blocks the action itself.
-- ============================================================================

alter table public.notification_log
  add column if not exists notification_id uuid references public.notifications(id) on delete set null;

-- 1. New client ---------------------------------------------------------------
create or replace function public.notify_client_created()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := coalesce(auth.uid(), new.created_by);
  v_who text := coalesce((select full_name from public.profiles where id = v_actor), 'Someone');
begin
  perform public.notify_user(new.organization_id, m.user_id, v_actor, 'clients'::public.notification_category,
    'client.created', 'client', new.id, v_who || ' added a new client: ' || new.display_name, 'info'::public.notification_priority)
  from public.memberships m
  where m.organization_id = new.organization_id and m.status = 'active'
    and m.user_id <> coalesce(v_actor, '00000000-0000-0000-0000-000000000000'::uuid)
    and public.member_has_permission(new.organization_id, m.user_id, 'clients.view')
    and public.member_has_branch_access(new.organization_id, m.user_id, new.branch_id);
  return new;
end;
$$;

drop trigger if exists trg_notify_client_created on public.clients;
create trigger trg_notify_client_created
  after insert on public.clients
  for each row execute function public.notify_client_created();

-- 2. Expense waiting for approval -------------------------------------------
create or replace function public.notify_expense_submitted()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner uuid := coalesce(new.user_id, new.created_by);
  v_who text := coalesce((select full_name from public.profiles where id = v_owner), 'Someone');
  v_branch uuid := (select branch_id from public.matters where id = new.matter_id);
begin
  if new.approval_status <> 'pending' or new.invoiced then return new; end if;
  if tg_op = 'UPDATE' and old.approval_status = 'pending' then return new; end if;

  perform public.notify_user(new.organization_id, m.user_id, v_owner, 'billing'::public.notification_category,
    'expense.submitted', 'expense', new.id,
    v_who || ' submitted an expense for approval: ' || new.description || ' (' ||
      public.org_currency_symbol(new.organization_id) || to_char(new.amount, 'FM999,999,999,990.00') || ')',
    'info'::public.notification_priority)
  from public.memberships m
  where m.organization_id = new.organization_id and m.status = 'active'
    and m.user_id <> coalesce(v_owner, '00000000-0000-0000-0000-000000000000'::uuid)
    and m.user_id <> coalesce(auth.uid(), '00000000-0000-0000-0000-000000000000'::uuid)
    and public.member_has_permission(new.organization_id, m.user_id, 'invoices.manage')
    and public.member_has_branch_access(new.organization_id, m.user_id, v_branch);
  return new;
end;
$$;

drop trigger if exists trg_notify_expense_submitted on public.expenses;
create trigger trg_notify_expense_submitted
  after insert or update of approval_status on public.expenses
  for each row execute function public.notify_expense_submitted();

-- 3. Email the finance / HR ones ---------------------------------------------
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
begin
  if new.action !~ '^(funds|leave|hr_request|inventory|expense|payroll|onboarding)\.' then return new; end if;

  begin
    select email_enabled into v_on from public.notification_preferences where user_id = new.user_id;
    if not coalesce(v_on, false) then return new; end if;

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
    -- Never let an email problem undo the request/decision itself.
    raise warning 'email_notification failed for %: %', new.id, sqlerrm;
  end;
  return new;
end;
$$;

drop trigger if exists trg_email_notification on public.notifications;
create trigger trg_email_notification
  after insert on public.notifications
  for each row execute function public.email_notification();

revoke all on function public.notify_client_created() from public, anon, authenticated;
revoke all on function public.notify_expense_submitted() from public, anon, authenticated;
revoke all on function public.email_notification() from public, anon, authenticated;
