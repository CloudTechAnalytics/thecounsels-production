-- 0233 — Delete a trust account that was never used.
--
-- Trust entries are never deleted (0231): mistakes are reversed so the
-- history stays complete. An account created by mistake, with no entries and
-- no reconciliations, hides no history, so it can be deleted outright.
-- Anything that has been used can still only be closed.

create or replace function public.trust_delete_account(p_account uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_acc public.trust_accounts;
begin
  select * into v_acc from public.trust_accounts where id = p_account;
  if v_acc.id is null then raise exception 'Trust account not found'; end if;
  perform public.trust_require_manage(v_acc.organization_id);

  if exists (select 1 from public.trust_transactions where trust_account_id = p_account) then
    raise exception 'This account has entries, so it can only be closed, not deleted. Trust records must be kept.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.trust_reconciliations where trust_account_id = p_account) then
    raise exception 'This account has been reconciled, so it can only be closed, not deleted. Trust records must be kept.' using errcode = 'P0001';
  end if;

  delete from public.trust_accounts where id = p_account;
  perform public.log_audit(v_acc.organization_id, 'trust.account_deleted', 'trust_account', p_account,
    'Unused trust account deleted: ' || v_acc.name);
end;
$$;

revoke all on function public.trust_delete_account(uuid) from public, anon;
grant execute on function public.trust_delete_account(uuid) to authenticated;

notify pgrst, 'reload schema';
