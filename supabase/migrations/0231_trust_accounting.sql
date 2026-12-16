-- ============================================================================
-- Migration 0231 — Trust (IOLTA / client account) accounting.
--
-- Client money a firm holds (retainers, settlement funds, money for costs)
-- must be kept apart from the firm's own money, tracked per client, never
-- overdrawn for any client, and reconciled against the bank every month
-- (ABA Model Rule 1.15 and its state equivalents; the same idea as client
-- accounts elsewhere). This adds:
--
--  * trust_accounts      — the firm's trust / IOLTA bank accounts.
--  * trust_transactions  — an append-only register. Every entry belongs to a
--                          client (optionally a matter). Deposits add,
--                          disbursements and fee transfers take away.
--                          Nothing is edited or deleted: a mistake is undone
--                          with a reversal entry, so the history stays intact.
--  * trust_reconciliations — three-way reconciliation: bank statement balance
--                          vs the trust register vs the sum of client ledgers.
--
-- All writes go through security-definer functions that require the
-- existing trust.manage permission (0003; Managing Partner, Partner, Finance)
-- and enforce the rules:
--  * no client's ledger in an account may go below zero;
--  * a fee transfer can pay one of that client's invoices, recorded as a
--    normal payment (method 'From trust'), and cannot exceed what the invoice owes.
-- Reading needs trust.manage or reports.financial.
-- ============================================================================

create table public.trust_accounts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 120),
  kind text not null default 'iolta' check (kind in ('iolta', 'trust', 'client')),
  bank_name text check (bank_name is null or length(bank_name) <= 120),
  account_last4 text check (account_last4 is null or account_last4 ~ '^[0-9A-Za-z]{2,6}$'),
  currency text not null default 'NGN' check (currency ~ '^[A-Z]{3}$'),
  is_active boolean not null default true,
  opened_on date,
  notes text check (notes is null or length(notes) <= 2000),
  created_by uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, name)
);

create table public.trust_transactions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  trust_account_id uuid not null references public.trust_accounts(id),
  client_id uuid not null references public.clients(id),
  matter_id uuid references public.matters(id) on delete set null,
  kind text not null check (kind in ('deposit', 'disbursement', 'fee_transfer', 'reversal')),
  direction smallint not null check (direction in (1, -1)),
  amount numeric(14, 2) not null check (amount > 0),
  entry_date date not null,
  reference text check (reference is null or length(reference) <= 120),
  counterparty text check (counterparty is null or length(counterparty) <= 200),
  memo text check (memo is null or length(memo) <= 1000),
  invoice_id uuid references public.invoices(id) on delete set null,
  payment_id uuid references public.payments(id) on delete set null,
  reverses_id uuid unique references public.trust_transactions(id),
  voided_at timestamptz,
  void_reason text,
  created_by uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  constraint trust_direction_matches_kind check (
    (kind = 'deposit' and direction = 1) or (kind in ('disbursement', 'fee_transfer') and direction = -1) or kind = 'reversal'
  )
);
create index trust_tx_account_idx on public.trust_transactions (trust_account_id, entry_date);
create index trust_tx_client_idx on public.trust_transactions (trust_account_id, client_id);
create index trust_tx_org_idx on public.trust_transactions (organization_id, entry_date desc);

create table public.trust_reconciliations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  trust_account_id uuid not null references public.trust_accounts(id) on delete cascade,
  statement_date date not null,
  statement_balance numeric(14, 2) not null,
  register_balance numeric(14, 2) not null,
  client_ledgers_total numeric(14, 2) not null,
  negative_ledgers int not null default 0,
  difference numeric(14, 2) not null,
  is_balanced boolean not null,
  notes text check (notes is null or length(notes) <= 2000),
  reconciled_by uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  unique (trust_account_id, statement_date)
);

-- ── Read access ────────────────────────────────────────────────────────────
create or replace function public.can_view_trust(p_org uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.has_permission(p_org, 'trust.manage') or public.has_permission(p_org, 'reports.financial');
$$;
revoke all on function public.can_view_trust(uuid) from public, anon;
grant execute on function public.can_view_trust(uuid) to authenticated;

alter table public.trust_accounts enable row level security;
alter table public.trust_transactions enable row level security;
alter table public.trust_reconciliations enable row level security;

create policy trust_accounts_select on public.trust_accounts for select to authenticated using (public.can_view_trust(organization_id));
create policy trust_tx_select on public.trust_transactions for select to authenticated using (public.can_view_trust(organization_id));
create policy trust_rec_select on public.trust_reconciliations for select to authenticated using (public.can_view_trust(organization_id));

-- Writes only through the functions below.
grant select on public.trust_accounts, public.trust_transactions, public.trust_reconciliations to authenticated;
revoke insert, update, delete on public.trust_accounts, public.trust_transactions, public.trust_reconciliations from authenticated, anon;
grant all on public.trust_accounts, public.trust_transactions, public.trust_reconciliations to service_role;

-- ── Helpers ────────────────────────────────────────────────────────────────
create or replace function public.trust_client_balance(p_account uuid, p_client uuid, p_as_of date default null)
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(sum(direction * amount), 0)
    from public.trust_transactions
   where trust_account_id = p_account and client_id = p_client
     and (p_as_of is null or entry_date <= p_as_of);
$$;
revoke all on function public.trust_client_balance(uuid, uuid, date) from public, anon, authenticated;

create or replace function public.trust_require_manage(p_org uuid)
returns void
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.has_permission(p_org, 'trust.manage') then
    raise exception 'You do not have permission to manage trust accounts' using errcode = '42501';
  end if;
end;
$$;
revoke all on function public.trust_require_manage(uuid) from public, anon, authenticated;

-- ── Accounts ───────────────────────────────────────────────────────────────
create or replace function public.trust_save_account(
  p_org uuid, p_id uuid, p_name text, p_kind text, p_bank_name text, p_account_last4 text,
  p_opened_on date, p_notes text, p_is_active boolean default true
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_currency text;
begin
  perform public.trust_require_manage(p_org);
  if p_id is null then
    select coalesce(nullif(settings->>'currency', ''), 'NGN') into v_currency from public.organizations where id = p_org;
    insert into public.trust_accounts (organization_id, name, kind, bank_name, account_last4, currency, opened_on, notes, is_active)
    values (p_org, trim(p_name), coalesce(p_kind, 'iolta'), nullif(trim(p_bank_name), ''), nullif(trim(p_account_last4), ''),
            v_currency, p_opened_on, nullif(trim(p_notes), ''), coalesce(p_is_active, true))
    returning id into v_id;
    perform public.log_audit(p_org, 'trust.account_created', 'trust_account', v_id, 'Trust account created: ' || trim(p_name));
  else
    update public.trust_accounts
       set name = trim(p_name), kind = coalesce(p_kind, kind), bank_name = nullif(trim(p_bank_name), ''),
           account_last4 = nullif(trim(p_account_last4), ''), opened_on = p_opened_on, notes = nullif(trim(p_notes), ''),
           is_active = coalesce(p_is_active, is_active), updated_at = now()
     where id = p_id and organization_id = p_org
    returning id into v_id;
    if v_id is null then raise exception 'Trust account not found'; end if;
    perform public.log_audit(p_org, 'trust.account_updated', 'trust_account', v_id, 'Trust account updated: ' || trim(p_name));
  end if;
  return v_id;
end;
$$;

-- ── Recording money in and out ─────────────────────────────────────────────
create or replace function public.trust_record(
  p_account uuid, p_client uuid, p_matter uuid, p_kind text, p_amount numeric, p_entry_date date,
  p_reference text default null, p_counterparty text default null, p_memo text default null, p_invoice uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_acc public.trust_accounts;
  v_inv public.invoices;
  v_balance numeric;
  v_payment uuid;
  v_id uuid;
  v_client_name text;
  v_direction smallint;
begin
  select * into v_acc from public.trust_accounts where id = p_account;
  if v_acc.id is null then raise exception 'Trust account not found'; end if;
  perform public.trust_require_manage(v_acc.organization_id);
  if not v_acc.is_active then raise exception 'This trust account is closed'; end if;
  if p_kind not in ('deposit', 'disbursement', 'fee_transfer') then raise exception 'Unknown entry type'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Enter an amount greater than zero'; end if;
  if p_entry_date is null then raise exception 'Enter the date'; end if;
  if p_entry_date > current_date + 1 then raise exception 'The date cannot be in the future'; end if;

  select display_name into v_client_name from public.clients where id = p_client and organization_id = v_acc.organization_id;
  if v_client_name is null then raise exception 'Client not found'; end if;
  if p_matter is not null and not exists (
    select 1 from public.matters where id = p_matter and organization_id = v_acc.organization_id and client_id = p_client
  ) then
    raise exception 'That matter does not belong to this client';
  end if;

  v_direction := case when p_kind = 'deposit' then 1 else -1 end;

  -- One writer at a time per client ledger, so two payments can't both pass
  -- the balance check.
  perform pg_advisory_xact_lock(hashtextextended(p_account::text || ':' || p_client::text, 0));

  if v_direction = -1 then
    v_balance := public.trust_client_balance(p_account, p_client);
    if p_amount > v_balance then
      raise exception 'Not enough in % trust ledger: balance is %, this would take it below zero',
        v_client_name || '''s', to_char(v_balance, 'FM999,999,999,990.00')
        using errcode = 'P0001';
    end if;
  end if;

  if p_invoice is not null then
    if p_kind <> 'fee_transfer' then raise exception 'Only a fee transfer can pay an invoice'; end if;
    select * into v_inv from public.invoices where id = p_invoice and organization_id = v_acc.organization_id;
    if v_inv.id is null then raise exception 'Invoice not found'; end if;
    if v_inv.client_id is distinct from p_client then raise exception 'That invoice belongs to a different client'; end if;
    if v_inv.status::text in ('draft', 'void', 'paid') then raise exception 'That invoice cannot take a payment (status: %)', v_inv.status; end if;
    if p_amount > v_inv.total - v_inv.amount_paid then
      raise exception 'The invoice only owes %', to_char(v_inv.total - v_inv.amount_paid, 'FM999,999,999,990.00');
    end if;
    insert into public.payments (organization_id, invoice_id, amount, method, reference, paid_at, created_by)
    values (v_acc.organization_id, p_invoice, p_amount, 'From trust', coalesce(nullif(trim(p_reference), ''), 'Transfer from trust'), p_entry_date, auth.uid())
    returning id into v_payment;
  end if;

  insert into public.trust_transactions (organization_id, trust_account_id, client_id, matter_id, kind, direction, amount, entry_date,
                                         reference, counterparty, memo, invoice_id, payment_id)
  values (v_acc.organization_id, p_account, p_client, p_matter, p_kind, v_direction, round(p_amount, 2), p_entry_date,
          nullif(trim(p_reference), ''), nullif(trim(p_counterparty), ''), nullif(trim(p_memo), ''), p_invoice, v_payment)
  returning id into v_id;

  perform public.log_audit(v_acc.organization_id, 'trust.' || p_kind, 'trust_transaction', v_id,
    initcap(replace(p_kind, '_', ' ')) || ' of ' || to_char(p_amount, 'FM999,999,999,990.00') || ' ' || v_acc.currency
      || ' for ' || v_client_name || ' (' || v_acc.name || ')',
    jsonb_build_object('account', p_account, 'client', p_client, 'matter', p_matter, 'invoice', p_invoice));
  return v_id;
end;
$$;

-- Undo an entry with a reversal (the original stays, marked voided).
create or replace function public.trust_reverse(p_transaction uuid, p_reason text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tx public.trust_transactions;
  v_balance numeric;
  v_id uuid;
begin
  select * into v_tx from public.trust_transactions where id = p_transaction;
  if v_tx.id is null then raise exception 'Entry not found'; end if;
  perform public.trust_require_manage(v_tx.organization_id);
  if v_tx.kind = 'reversal' then raise exception 'A reversal cannot itself be reversed; record a new entry instead'; end if;
  if v_tx.voided_at is not null then raise exception 'This entry has already been reversed'; end if;
  if nullif(trim(p_reason), '') is null then raise exception 'Give a reason for the reversal'; end if;

  perform pg_advisory_xact_lock(hashtextextended(v_tx.trust_account_id::text || ':' || v_tx.client_id::text, 0));

  -- Reversing a deposit takes money out: it must not overdraw the client.
  if v_tx.direction = 1 then
    v_balance := public.trust_client_balance(v_tx.trust_account_id, v_tx.client_id);
    if v_tx.amount > v_balance then
      raise exception 'Reversing this deposit would take the client''s trust ledger below zero (balance %)', to_char(v_balance, 'FM999,999,999,990.00');
    end if;
  end if;

  insert into public.trust_transactions (organization_id, trust_account_id, client_id, matter_id, kind, direction, amount, entry_date,
                                         reference, counterparty, memo, reverses_id)
  values (v_tx.organization_id, v_tx.trust_account_id, v_tx.client_id, v_tx.matter_id, 'reversal', -v_tx.direction, v_tx.amount, current_date,
          v_tx.reference, v_tx.counterparty, 'Reversal: ' || trim(p_reason), v_tx.id)
  returning id into v_id;

  update public.trust_transactions set voided_at = now(), void_reason = trim(p_reason) where id = v_tx.id;

  -- A fee transfer that paid an invoice: take that payment off the invoice too.
  if v_tx.payment_id is not null then
    delete from public.payments where id = v_tx.payment_id;
  end if;

  perform public.log_audit(v_tx.organization_id, 'trust.reversed', 'trust_transaction', v_tx.id,
    'Reversed a ' || replace(v_tx.kind, '_', ' ') || ' of ' || to_char(v_tx.amount, 'FM999,999,999,990.00') || ': ' || trim(p_reason));
  return v_id;
end;
$$;

-- ── Three-way reconciliation ───────────────────────────────────────────────
create or replace function public.trust_reconcile(p_account uuid, p_statement_date date, p_statement_balance numeric, p_notes text default null)
returns public.trust_reconciliations
language plpgsql
security definer
set search_path = public
as $$
declare
  v_acc public.trust_accounts;
  v_register numeric;
  v_ledgers numeric;
  v_negative int;
  v_row public.trust_reconciliations;
begin
  select * into v_acc from public.trust_accounts where id = p_account;
  if v_acc.id is null then raise exception 'Trust account not found'; end if;
  perform public.trust_require_manage(v_acc.organization_id);
  if p_statement_date is null or p_statement_balance is null then raise exception 'Enter the statement date and closing balance'; end if;

  select coalesce(sum(direction * amount), 0) into v_register
    from public.trust_transactions where trust_account_id = p_account and entry_date <= p_statement_date;

  select coalesce(sum(b), 0), count(*) filter (where b < 0) into v_ledgers, v_negative
    from (select sum(direction * amount) as b from public.trust_transactions
           where trust_account_id = p_account and entry_date <= p_statement_date group by client_id) per_client;

  insert into public.trust_reconciliations (organization_id, trust_account_id, statement_date, statement_balance, register_balance,
                                            client_ledgers_total, negative_ledgers, difference, is_balanced, notes, reconciled_by)
  values (v_acc.organization_id, p_account, p_statement_date, round(p_statement_balance, 2), v_register, v_ledgers, v_negative,
          round(p_statement_balance, 2) - v_register,
          round(p_statement_balance, 2) = v_register and v_register = v_ledgers and v_negative = 0,
          nullif(trim(p_notes), ''), auth.uid())
  on conflict (trust_account_id, statement_date) do update
     set statement_balance = excluded.statement_balance, register_balance = excluded.register_balance,
         client_ledgers_total = excluded.client_ledgers_total, negative_ledgers = excluded.negative_ledgers,
         difference = excluded.difference, is_balanced = excluded.is_balanced, notes = excluded.notes,
         reconciled_by = excluded.reconciled_by, created_at = now()
  returning * into v_row;

  perform public.log_audit(v_acc.organization_id, 'trust.reconciled', 'trust_account', p_account,
    'Reconciled ' || v_acc.name || ' to ' || to_char(p_statement_date, 'DD Mon YYYY') || case when v_row.is_balanced then ' (balanced)' else ' (NOT balanced)' end);
  return v_row;
end;
$$;

revoke all on function public.trust_save_account(uuid, uuid, text, text, text, text, date, text, boolean) from public, anon;
revoke all on function public.trust_record(uuid, uuid, uuid, text, numeric, date, text, text, text, uuid) from public, anon;
revoke all on function public.trust_reverse(uuid, text) from public, anon;
revoke all on function public.trust_reconcile(uuid, date, numeric, text) from public, anon;
grant execute on function public.trust_save_account(uuid, uuid, text, text, text, text, date, text, boolean) to authenticated;
grant execute on function public.trust_record(uuid, uuid, uuid, text, numeric, date, text, text, text, uuid) to authenticated;
grant execute on function public.trust_reverse(uuid, text) to authenticated;
grant execute on function public.trust_reconcile(uuid, date, numeric, text) to authenticated;

notify pgrst, 'reload schema';
