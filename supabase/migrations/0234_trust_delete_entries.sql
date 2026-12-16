-- 0234 — Let trust managers delete trust entries and reconciliations.
--
-- Owner decision (2026-12-16): Managing Partners, Partners and Finance
-- (trust.manage) may delete client-ledger / register entries and saved
-- reconciliations, not only reverse them. Safeguards:
--  * a reason is required, and the audit log keeps a full copy of what was
--    deleted, by whom and when (the record survives there);
--  * a deletion may never take a client's trust balance below zero;
--  * an entry that was reversed and its reversal are deleted together (the
--    pair nets to zero, so balances stay correct);
--  * deleting a fee transfer that paid an invoice removes that payment too.

create or replace function public.trust_delete_entry(p_transaction uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tx public.trust_transactions;
  v_orig public.trust_transactions;
  v_rev public.trust_transactions;
  v_balance numeric;
  v_client text;
begin
  select * into v_tx from public.trust_transactions where id = p_transaction;
  if v_tx.id is null then raise exception 'Entry not found'; end if;
  perform public.trust_require_manage(v_tx.organization_id);
  if nullif(trim(p_reason), '') is null then raise exception 'Give a reason for deleting this entry'; end if;

  perform pg_advisory_xact_lock(hashtextextended(v_tx.trust_account_id::text || ':' || v_tx.client_id::text, 0));
  select display_name into v_client from public.clients where id = v_tx.client_id;

  -- Work out the pair: the original entry and its reversal, if any.
  if v_tx.kind = 'reversal' then
    select * into v_orig from public.trust_transactions where id = v_tx.reverses_id;
    v_rev := v_tx;
  else
    v_orig := v_tx;
    select * into v_rev from public.trust_transactions where reverses_id = v_tx.id;
  end if;

  if v_rev.id is not null and v_orig.id is not null then
    -- A reversed entry and its reversal cancel out: remove both together.
    delete from public.trust_transactions where id = v_rev.id;
    delete from public.trust_transactions where id = v_orig.id;
    perform public.log_audit(v_tx.organization_id, 'trust.entry_deleted', 'trust_transaction', v_orig.id,
      'Deleted a reversed ' || replace(v_orig.kind, '_', ' ') || ' of ' || to_char(v_orig.amount, 'FM999,999,999,990.00')
        || ' and its reversal for ' || coalesce(v_client, 'a client') || ': ' || trim(p_reason),
      jsonb_build_object('reason', trim(p_reason), 'deleted', jsonb_build_array(to_jsonb(v_orig), to_jsonb(v_rev))));
    return;
  end if;

  -- A single entry: removing it must not overdraw the client.
  v_balance := public.trust_client_balance(v_tx.trust_account_id, v_tx.client_id) - v_tx.direction * v_tx.amount;
  if v_balance < 0 then
    raise exception 'Deleting this entry would take % trust balance below zero (%). Record or delete the payments that used this money first.',
      coalesce(v_client || '''s', 'the client''s'), to_char(v_balance, 'FM999,999,999,990.00') using errcode = 'P0001';
  end if;

  if v_tx.payment_id is not null then
    delete from public.payments where id = v_tx.payment_id;
  end if;
  delete from public.trust_transactions where id = v_tx.id;

  perform public.log_audit(v_tx.organization_id, 'trust.entry_deleted', 'trust_transaction', v_tx.id,
    'Deleted a ' || replace(v_tx.kind, '_', ' ') || ' of ' || to_char(v_tx.amount, 'FM999,999,999,990.00')
      || ' for ' || coalesce(v_client, 'a client') || ': ' || trim(p_reason),
    jsonb_build_object('reason', trim(p_reason), 'deleted', jsonb_build_array(to_jsonb(v_tx)), 'invoice_payment_removed', v_tx.payment_id is not null));
end;
$$;

create or replace function public.trust_delete_reconciliation(p_reconciliation uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rec public.trust_reconciliations;
begin
  select * into v_rec from public.trust_reconciliations where id = p_reconciliation;
  if v_rec.id is null then raise exception 'Reconciliation not found'; end if;
  perform public.trust_require_manage(v_rec.organization_id);
  if nullif(trim(p_reason), '') is null then raise exception 'Give a reason for deleting this reconciliation'; end if;

  delete from public.trust_reconciliations where id = p_reconciliation;
  perform public.log_audit(v_rec.organization_id, 'trust.reconciliation_deleted', 'trust_account', v_rec.trust_account_id,
    'Deleted the reconciliation for ' || to_char(v_rec.statement_date, 'DD Mon YYYY') || ': ' || trim(p_reason),
    jsonb_build_object('reason', trim(p_reason), 'deleted', to_jsonb(v_rec)));
end;
$$;

revoke all on function public.trust_delete_entry(uuid, text) from public, anon;
revoke all on function public.trust_delete_reconciliation(uuid, text) from public, anon;
grant execute on function public.trust_delete_entry(uuid, text) to authenticated;
grant execute on function public.trust_delete_reconciliation(uuid, text) to authenticated;

notify pgrst, 'reload schema';
