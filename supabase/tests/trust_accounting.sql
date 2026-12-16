-- Trust accounting (0231). TESTING ONLY — everything is rolled back by the
-- final raise. Expect "RESULTS: ... failures=0".
do $$
declare
  v_org uuid; v_mgr uuid; v_staff uuid; v_client uuid; v_other_client uuid;
  v_acc uuid; v_dep uuid; v_fee uuid; v_inv uuid; v_paid numeric; v_bal numeric; v_rec public.trust_reconciliations;
  v_n int; log text := ''; fails int := 0;
begin
  select m.organization_id, m.user_id into v_org, v_mgr from public.memberships m
   where m.status = 'active' and public.member_has_permission(m.organization_id, m.user_id, 'trust.manage')
     and exists (select 1 from public.clients c where c.organization_id = m.organization_id)
   limit 1;
  select m.user_id into v_staff from public.memberships m
   where m.organization_id = v_org and m.status = 'active'
     and not public.member_has_permission(m.organization_id, m.user_id, 'trust.manage')
     and not public.member_has_permission(m.organization_id, m.user_id, 'reports.financial')
   limit 1;
  select id into v_client from public.clients where organization_id = v_org limit 1;
  select id into v_other_client from public.clients where organization_id <> v_org limit 1;
  insert into public.invoices (organization_id, client_id, status, subtotal, total, issue_date)
  values (v_org, v_client, 'sent', 500, 500, current_date) returning id into v_inv;

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_mgr, 'role', 'authenticated')::text, true);

  v_acc := public.trust_save_account(v_org, null, 'Zz Test IOLTA', 'iolta', 'Test Bank', '1234', current_date, null, true);
  v_dep := public.trust_record(v_acc, v_client, null, 'deposit', 1000, current_date, 'WIRE-1', 'Client', 'Retainer');
  perform public.trust_record(v_acc, v_client, null, 'disbursement', 300, current_date, 'CHK-101', 'Court clerk', 'Filing fee');

  begin
    perform public.trust_record(v_acc, v_client, null, 'disbursement', 800, current_date);
    fails := fails + 1; log := log || ' overdraw=ALLOWED';
  exception when others then log := log || ' overdraw=blocked'; end;

  v_fee := public.trust_record(v_acc, v_client, null, 'fee_transfer', 200, current_date, null, null, 'Earned fees', v_inv);
  select amount_paid into v_paid from public.invoices where id = v_inv;
  if v_paid = 200 then log := log || ' invoice_paid=ok'; else fails := fails + 1; log := log || ' invoice_paid=' || v_paid; end if;

  begin
    perform public.trust_record(v_acc, v_client, null, 'fee_transfer', 400, current_date, null, null, null, v_inv);
    fails := fails + 1; log := log || ' invoice_overpay=ALLOWED';
  exception when others then log := log || ' invoice_overpay=blocked'; end;

  perform public.trust_reverse(v_fee, 'Wrong invoice');
  select amount_paid into v_paid from public.invoices where id = v_inv;
  if v_paid = 0 then log := log || ' reversal_unpaid_invoice=ok'; else fails := fails + 1; log := log || ' reversal_invoice=' || v_paid; end if;

  begin
    perform public.trust_reverse(v_fee, 'again');
    fails := fails + 1; log := log || ' double_reverse=ALLOWED';
  exception when others then log := log || ' double_reverse=blocked'; end;

  begin  -- balance is 700; reversing the 1,000 deposit would overdraw
    perform public.trust_reverse(v_dep, 'test');
    fails := fails + 1; log := log || ' reverse_deposit_overdraw=ALLOWED';
  exception when others then log := log || ' reverse_deposit_overdraw=blocked'; end;

  begin
    perform public.trust_record(v_acc, v_other_client, null, 'deposit', 10, current_date);
    fails := fails + 1; log := log || ' other_firm_client=ALLOWED';
  exception when others then log := log || ' other_firm_client=blocked'; end;

  v_rec := public.trust_reconcile(v_acc, current_date, 700, null);
  if v_rec.is_balanced and v_rec.register_balance = 700 and v_rec.client_ledgers_total = 700 then log := log || ' reconcile_ok=balanced';
  else fails := fails + 1; log := log || format(' reconcile=%s/%s/%s', v_rec.is_balanced, v_rec.register_balance, v_rec.client_ledgers_total); end if;
  v_rec := public.trust_reconcile(v_acc, current_date, 650, null);
  if not v_rec.is_balanced and v_rec.difference = -50 then log := log || ' reconcile_short=flagged'; else fails := fails + 1; log := log || ' reconcile_short=' || v_rec.difference; end if;

  begin
    insert into public.trust_transactions (organization_id, trust_account_id, client_id, kind, direction, amount, entry_date)
    values (v_org, v_acc, v_client, 'deposit', 1, 5, current_date);
    fails := fails + 1; log := log || ' direct_insert=ALLOWED';
  exception when others then log := log || ' direct_insert=blocked'; end;
  begin
    update public.trust_transactions set amount = 1 where id = v_dep;
    get diagnostics v_n = row_count;
    if v_n > 0 then fails := fails + 1; log := log || ' direct_edit=ALLOWED'; else log := log || ' direct_edit=blocked'; end if;
  exception when others then log := log || ' direct_edit=blocked'; end;

  if v_staff is not null then
    perform set_config('request.jwt.claims', json_build_object('sub', v_staff, 'role', 'authenticated')::text, true);
    select count(*) into v_n from public.trust_transactions where trust_account_id = v_acc;
    if v_n = 0 then log := log || ' staff_cannot_see=ok'; else fails := fails + 1; log := log || ' staff_sees=' || v_n; end if;
    begin
      perform public.trust_record(v_acc, v_client, null, 'deposit', 10, current_date);
      fails := fails + 1; log := log || ' staff_write=ALLOWED';
    exception when others then log := log || ' staff_write=blocked'; end;
  else
    log := log || ' staff_checks=skipped';
  end if;

  -- 0233: an unused account can be deleted; a used one cannot (as manager)
  perform set_config('request.jwt.claims', json_build_object('sub', v_mgr, 'role', 'authenticated')::text, true);
  begin
    perform public.trust_delete_account(v_acc);
    fails := fails + 1; log := log || ' delete_used=ALLOWED';
  exception when others then log := log || ' delete_used=blocked'; end;
  declare v_empty uuid; v_left int;
  begin
    v_empty := public.trust_save_account(v_org, null, 'Zz Empty Account', 'trust', null, null, null, null, true);
    if v_staff is not null then
      perform set_config('request.jwt.claims', json_build_object('sub', v_staff, 'role', 'authenticated')::text, true);
      begin
        perform public.trust_delete_account(v_empty);
        fails := fails + 1; log := log || ' staff_delete=ALLOWED';
      exception when others then log := log || ' staff_delete=blocked'; end;
      perform set_config('request.jwt.claims', json_build_object('sub', v_mgr, 'role', 'authenticated')::text, true);
    end if;
    perform public.trust_delete_account(v_empty);
    reset role;
    select count(*) into v_left from public.trust_accounts where id = v_empty;
    if v_left = 0 then log := log || ' delete_unused=ok'; else fails := fails + 1; log := log || ' delete_unused=FAILED'; end if;
  end;

  -- 0234: managers can delete entries and reconciliations, safely
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_mgr, 'role', 'authenticated')::text, true);
  declare v_acc2 uuid; v_d uuid; v_p uuid; v_f uuid; v_r uuid; v_n2 int; v_bal2 numeric; v_paid2 numeric; v_rec2 public.trust_reconciliations; v_audit int;
  begin
    v_acc2 := public.trust_save_account(v_org, null, 'Zz Delete Test', 'trust', null, null, null, null, true);
    v_d := public.trust_record(v_acc2, v_client, null, 'deposit', 1000, current_date);
    v_p := public.trust_record(v_acc2, v_client, null, 'disbursement', 700, current_date);
    begin  -- deleting the deposit would leave -700
      perform public.trust_delete_entry(v_d, 'test');
      fails := fails + 1; log := log || ' delete_overdraw=ALLOWED';
    exception when others then log := log || ' delete_overdraw=blocked'; end;
    begin
      perform public.trust_delete_entry(v_p, '');
      fails := fails + 1; log := log || ' delete_no_reason=ALLOWED';
    exception when others then log := log || ' delete_no_reason=blocked'; end;
    perform public.trust_delete_entry(v_p, 'Entered twice');
    reset role;
    select coalesce(sum(direction*amount),0) into v_bal2 from public.trust_transactions where trust_account_id = v_acc2;
    select count(*) into v_audit from public.audit_logs where action = 'trust.entry_deleted' and metadata->>'reason' = 'Entered twice';
    if v_bal2 = 1000 and v_audit = 1 then log := log || ' delete_entry=ok+audited'; else fails := fails + 1; log := log || format(' delete_entry=%s/%s', v_bal2, v_audit); end if;
    perform set_config('role', 'authenticated', true);
    -- fee transfer paying the invoice, then delete it: payment goes too
    v_f := public.trust_record(v_acc2, v_client, null, 'fee_transfer', 100, current_date, null, null, null, v_inv);
    perform public.trust_delete_entry(v_f, 'Wrong invoice');
    reset role;
    select amount_paid into v_paid2 from public.invoices where id = v_inv;
    if v_paid2 = 0 then log := log || ' delete_fee_unpays_invoice=ok'; else fails := fails + 1; log := log || ' delete_fee_invoice=' || v_paid2; end if;
    perform set_config('role', 'authenticated', true);
    -- reversed pair is removed together
    v_r := public.trust_record(v_acc2, v_client, null, 'disbursement', 50, current_date);
    perform public.trust_reverse(v_r, 'oops');
    perform public.trust_delete_entry((select id from public.trust_transactions where reverses_id = v_r), 'clean up');
    reset role;
    select count(*) into v_n2 from public.trust_transactions where id = v_r or reverses_id = v_r;
    if v_n2 = 0 then log := log || ' delete_pair=ok'; else fails := fails + 1; log := log || ' delete_pair=' || v_n2; end if;
    perform set_config('role', 'authenticated', true);
    v_rec2 := public.trust_reconcile(v_acc2, current_date, 1000, null);
    perform public.trust_delete_reconciliation(v_rec2.id, 'Wrong statement date');
    reset role;
    select count(*) into v_n2 from public.trust_reconciliations where id = v_rec2.id;
    if v_n2 = 0 then log := log || ' delete_reconciliation=ok'; else fails := fails + 1; log := log || ' delete_reconciliation=FAILED'; end if;
    if v_staff is not null then
      perform set_config('role', 'authenticated', true);
      perform set_config('request.jwt.claims', json_build_object('sub', v_staff, 'role', 'authenticated')::text, true);
      begin
        perform public.trust_delete_entry(v_d, 'staff');
        fails := fails + 1; log := log || ' staff_delete_entry=ALLOWED';
      exception when others then log := log || ' staff_delete_entry=blocked'; end;
      reset role;
    end if;
  end;

  raise exception 'RESULTS:% failures=%', log, fails;
end $$;
