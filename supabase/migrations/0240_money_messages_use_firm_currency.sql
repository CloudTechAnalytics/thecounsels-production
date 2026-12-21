-- ============================================================================
-- Migration 0240 — Money in messages uses the firm's own currency.
--
-- Since firms can bill in any currency (0229), 21 functions still wrote a
-- hard-coded "₦" into timeline entries, notifications and audit lines —
-- e.g. a US firm's matter timeline read "logged an expense: ₦640.00". The
-- amounts were always in the firm's currency; only the sign was wrong.
--
-- org_currency_symbol() gives the firm's sign (₦ for naira firms, so nothing
-- changes for them); every message now uses it. Error messages simply drop
-- the sign. Function bodies are otherwise exactly as they were on production.
-- ============================================================================

create or replace function public.org_currency_symbol(p_org uuid)
returns text
language sql
stable
security definer
set search_path to 'public'
as $$
  select coalesce((
    select case upper(coalesce(nullif(o.settings->>'currency', ''), 'NGN'))
      when 'NGN' then '₦' when 'USD' then '$' when 'CAD' then '$' when 'AUD' then '$' when 'NZD' then '$'
      when 'SGD' then '$' when 'HKD' then '$' when 'GBP' then '£' when 'EUR' then '€' when 'GHS' then 'GH₵'
      when 'KES' then 'KSh ' when 'UGX' then 'USh ' when 'TZS' then 'TSh ' when 'ZAR' then 'R' when 'INR' then '₹'
      when 'JPY' then '¥' when 'CNY' then '¥' when 'AED' then 'AED ' when 'XOF' then 'CFA ' when 'XAF' then 'FCFA '
      when 'EGP' then 'E£' when 'MAD' then 'MAD ' when 'RWF' then 'RF '
      else upper(o.settings->>'currency') || ' '
    end
    from public.organizations o where o.id = p_org
  ), '₦');
$$;
grant execute on function public.org_currency_symbol(uuid) to authenticated, service_role;

-- claim_fund_reimbursement  (organisation: rec.organization_id)
CREATE OR REPLACE FUNCTION public.claim_fund_reimbursement(p_request uuid, p_amount numeric, p_reason text DEFAULT NULL::text, p_evidence_path text DEFAULT NULL::text, p_evidence_name text DEFAULT NULL::text)
 RETURNS fund_refunds
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  rec public.fund_requests;
  claim public.fund_refunds;
  v_claimable numeric(14,2);
  v_headroom numeric(14,2);
begin
  select * into rec from public.fund_requests where id = p_request for update;
  if rec.id is null or rec.user_id <> auth.uid() then
    raise exception 'Fund request not found';
  end if;
  if rec.status not in ('partially_retired', 'retirement_submitted', 'disbursed') then
    raise exception 'Reimbursement can only be claimed on an open advance';
  end if;
  v_claimable := public.fund_claimable(rec.id);
  if v_claimable <= 0 then
    raise exception 'Your verified expenses are not above the amount you were paid, so there is nothing to claim';
  end if;
  if p_amount is null or p_amount <= 0 or p_amount > v_claimable then
    raise exception 'You can claim between 1 and % (verified spend above what you were paid)', v_claimable;
  end if;
  if p_evidence_path is not null and split_part(p_evidence_path, '/', 2) <> rec.id::text then
    raise exception 'Evidence file does not belong to this request';
  end if;

  -- Spend still inside the originally approved amount was already authorised.
  v_headroom := greatest(coalesce(rec.approved_amount, rec.amount) - rec.disbursed_amount - rec.reimbursed_amount - rec.reimbursement_due, 0);

  insert into public.fund_refunds (organization_id, request_id, amount, received_on, notes, direction, status,
                                   declared_by, declared_at, recorded_by, evidence_path, evidence_name,
                                   approved_amount, approved_at, auto_approved)
  values (rec.organization_id, rec.id, round(p_amount, 2), current_date, nullif(trim(coalesce(p_reason, '')), ''),
          'reimbursement', case when p_amount <= v_headroom then 'approved' else 'claimed' end,
          auth.uid(), now(), auth.uid(), p_evidence_path, p_evidence_name,
          case when p_amount <= v_headroom then round(p_amount, 2) end,
          case when p_amount <= v_headroom then now() end,
          p_amount <= v_headroom)
  returning * into claim;
  update public.fund_requests set last_retirement_at = now() where id = rec.id;
  perform public.settle_fund_request(rec.id);

  perform public.log_audit(rec.organization_id, 'funds.reimbursement_claimed', 'fund_request', rec.id,
    'Reimbursement of ' || public.org_currency_symbol(rec.organization_id) || '' || to_char(p_amount, 'FM999,999,999,990.00') || ' claimed for ' || rec.request_number
      || case when claim.auto_approved then ' (within the originally approved amount — approved automatically)' else '' end,
    jsonb_build_object('claim_id', claim.id, 'amount', p_amount, 'reason', p_reason, 'auto_approved', claim.auto_approved));

  if claim.auto_approved then
    perform public.notify_fund_managers(rec.id, 'funds.reimbursement_due',
      'Reimbursement of ' || public.org_currency_symbol(rec.organization_id) || '' || to_char(p_amount, 'FM999,999,999,990.00') || ' for ' || rec.request_number || ' is ready to pay');
  else
    perform public.notify_user(rec.organization_id, m.user_id, auth.uid(), 'hr', 'funds.reimbursement_claimed', 'fund_request', rec.id,
      'Reimbursement of ' || public.org_currency_symbol(rec.organization_id) || '' || to_char(p_amount, 'FM999,999,999,990.00') || ' claimed on ' || rec.request_number || ' needs your approval', 'info')
    from public.memberships m
    where m.organization_id = rec.organization_id and m.status = 'active'
      and public.can_approve_reimbursement(rec.id, m.user_id);
  end if;
  return claim;
end;
$function$;

-- decide_fund_reimbursement  (organisation: rec.organization_id)
CREATE OR REPLACE FUNCTION public.decide_fund_reimbursement(p_claim uuid, p_approve boolean, p_amount numeric DEFAULT NULL::numeric, p_reason text DEFAULT NULL::text)
 RETURNS fund_requests
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  claim public.fund_refunds;
  rec public.fund_requests;
  v_amount numeric(14,2);
begin
  select * into claim from public.fund_refunds where id = p_claim and direction = 'reimbursement' for update;
  if claim.id is null then
    raise exception 'Reimbursement claim not found';
  end if;
  select * into rec from public.fund_requests where id = claim.request_id for update;
  if not public.can_approve_reimbursement(rec.id, auth.uid()) then
    raise exception 'You are not an approver for this reimbursement' using errcode = '42501';
  end if;
  if claim.status <> 'claimed' then
    raise exception 'This claim has already been %', claim.status;
  end if;
  v_amount := coalesce(round(p_amount, 2), claim.amount);
  if p_approve and (v_amount <= 0 or v_amount > claim.amount) then
    raise exception 'Approve between 1 and the % claimed', claim.amount;
  end if;
  if (not p_approve or v_amount < claim.amount) and coalesce(trim(p_reason), '') = '' then
    raise exception 'Give a reason for declining (or approving less than claimed)';
  end if;

  update public.fund_refunds set
    status = case when p_approve then 'approved' else 'rejected' end,
    approved_amount = case when p_approve then v_amount end,
    approved_by = auth.uid(), approved_at = now(),
    rejection_reason = nullif(trim(coalesce(p_reason, '')), '')
  where id = claim.id;
  rec := public.settle_fund_request(rec.id);

  perform public.log_audit(rec.organization_id,
    case when p_approve then 'funds.reimbursement_approved' else 'funds.reimbursement_declined' end, 'fund_request', rec.id,
    case when p_approve
      then 'Reimbursement of ' || public.org_currency_symbol(rec.organization_id) || '' || to_char(v_amount, 'FM999,999,999,990.00') || ' approved for ' || rec.request_number
           || case when v_amount < claim.amount then ' (' || public.org_currency_symbol(rec.organization_id) || '' || to_char(claim.amount - v_amount, 'FM999,999,999,990.00') || ' borne by the employee)' else '' end
      else 'Reimbursement claim of ' || public.org_currency_symbol(rec.organization_id) || '' || to_char(claim.amount, 'FM999,999,999,990.00') || ' declined for ' || rec.request_number || ' — borne by the employee' end,
    jsonb_build_object('claim_id', claim.id, 'claimed', claim.amount, 'approved', case when p_approve then v_amount end, 'reason', p_reason));
  perform public.notify_user(rec.organization_id, rec.user_id, auth.uid(), 'hr',
    case when p_approve then 'funds.reimbursement_approved' else 'funds.reimbursement_declined' end, 'fund_request', rec.id,
    case when p_approve then 'Your reimbursement of ' || public.org_currency_symbol(rec.organization_id) || '' || to_char(v_amount, 'FM999,999,999,990.00') || ' for ' || rec.request_number || ' was approved — finance will pay it'
         else 'Your reimbursement claim for ' || rec.request_number || ' was declined: ' || trim(p_reason) end,
    'info');
  if p_approve then
    perform public.notify_fund_managers(rec.id, 'funds.reimbursement_due',
      'Reimbursement of ' || public.org_currency_symbol(rec.organization_id) || '' || to_char(v_amount, 'FM999,999,999,990.00') || ' for ' || rec.request_number || ' is approved — please pay it');
  end if;
  return rec;
end;
$function$;

-- decide_fund_request  (organisation: rec.organization_id)
CREATE OR REPLACE FUNCTION public.decide_fund_request(p_request uuid, p_decision text, p_comment text DEFAULT NULL::text, p_amount numeric DEFAULT NULL::numeric)
 RETURNS fund_requests
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  rec public.fund_requests;
  st public.fund_request_approvals;
  v_for uuid;
  v_next integer;
  v_ceiling numeric(14,2);
begin
  if p_decision not in ('approve', 'reject', 'return') then
    raise exception 'Unknown decision';
  end if;
  select * into rec from public.fund_requests where id = p_request for update;
  if rec.id is null then
    raise exception 'Fund request not found';
  end if;
  if rec.status <> 'pending' then
    raise exception 'This request is no longer awaiting approval';
  end if;

  for st in
    select * from public.fund_request_approvals
    where request_id = rec.id and round = rec.current_round and status = 'pending'
    order by step, id
  loop
    v_for := public.fund_step_acting_for(st.id, auth.uid());
    exit when v_for is not null;
  end loop;
  if v_for is null then
    raise exception 'You are not an approver for this request' using errcode = '42501';
  end if;
  if p_decision in ('reject', 'return') and coalesce(trim(p_comment), '') = '' then
    raise exception 'Give a reason';
  end if;

  v_ceiling := coalesce(rec.approved_amount, rec.amount);
  if p_decision = 'approve' and p_amount is not null and (p_amount <= 0 or p_amount > v_ceiling) then
    raise exception 'Approved amount must be between 1 and %', v_ceiling;
  end if;

  update public.fund_request_approvals set
    status = case p_decision when 'approve' then 'approved' when 'reject' then 'rejected' else 'returned' end,
    acted_by = auth.uid(), acted_at = now(),
    acted_as_delegate_for = case when v_for <> auth.uid() then v_for end,
    approved_amount = case when p_decision = 'approve' then coalesce(round(p_amount, 2), v_ceiling) end,
    comment = nullif(trim(coalesce(p_comment, '')), '')
  where id = st.id;

  if p_decision = 'reject' then
    update public.fund_request_approvals set status = 'skipped'
    where request_id = rec.id and round = rec.current_round and status in ('waiting', 'pending');
    update public.fund_requests set status = 'rejected', updated_at = now() where id = rec.id returning * into rec;
    perform public.log_audit(rec.organization_id, 'funds.rejected', 'fund_request', rec.id,
      'Fund request ' || rec.request_number || ' rejected', jsonb_build_object('comment', p_comment, 'step', st.step_name));
    perform public.notify_user(rec.organization_id, rec.user_id, auth.uid(), 'hr', 'funds.rejected',
      'fund_request', rec.id, 'Your fund request ' || rec.request_number || ' was rejected', 'info');
    return rec;
  end if;

  if p_decision = 'return' then
    update public.fund_request_approvals set status = 'skipped'
    where request_id = rec.id and round = rec.current_round and status in ('waiting', 'pending');
    update public.fund_requests set status = 'returned', updated_at = now() where id = rec.id returning * into rec;
    perform public.log_audit(rec.organization_id, 'funds.returned', 'fund_request', rec.id,
      'Fund request ' || rec.request_number || ' returned for clarification', jsonb_build_object('comment', p_comment, 'step', st.step_name));
    perform public.notify_user(rec.organization_id, rec.user_id, auth.uid(), 'hr', 'funds.returned',
      'fund_request', rec.id, 'Your fund request ' || rec.request_number || ' needs clarification', 'info');
    return rec;
  end if;

  update public.fund_requests set approved_amount = coalesce(round(p_amount, 2), v_ceiling), updated_at = now()
  where id = rec.id returning * into rec;

  perform public.log_audit(rec.organization_id, 'funds.step_approved', 'fund_request', rec.id,
    'Fund request ' || rec.request_number || ' approved at "' || coalesce(st.step_name, st.stage) || '"',
    jsonb_build_object('step', st.step_name, 'amount', rec.approved_amount, 'delegate_for', case when v_for <> auth.uid() then v_for end));

  -- Parallel steps: wait until every row in this step group is decided.
  if exists (select 1 from public.fund_request_approvals where request_id = rec.id and round = rec.current_round and step = st.step and status = 'pending') then
    return rec;
  end if;

  select min(step) into v_next from public.fund_request_approvals where request_id = rec.id and round = rec.current_round and status = 'waiting';
  if v_next is not null then
    update public.fund_request_approvals set status = 'pending' where request_id = rec.id and round = rec.current_round and status = 'waiting' and step = v_next;
    update public.fund_requests set current_step = v_next where id = rec.id returning * into rec;
    perform public.notify_fund_step(rec.id);
  else
    update public.fund_requests set status = 'approved', updated_at = now() where id = rec.id returning * into rec;
    perform public.log_audit(rec.organization_id, 'funds.approved', 'fund_request', rec.id,
      'Fund request ' || rec.request_number || ' approved', jsonb_build_object('requested', rec.amount, 'approved', rec.approved_amount));
    perform public.notify_user(rec.organization_id, rec.user_id, auth.uid(), 'hr', 'funds.approved',
      'fund_request', rec.id,
      'Your fund request ' || rec.request_number || ' was approved'
        || case when rec.approved_amount < rec.amount then ' for ' || public.org_currency_symbol(rec.organization_id) || '' || to_char(rec.approved_amount, 'FM999,999,999,990.00') else '' end,
      'info');
    perform public.notify_fund_managers(rec.id, 'funds.ready_to_disburse',
      'Fund request ' || rec.request_number || ' is approved and ready to pay out');
  end if;
  return rec;
end;
$function$;

-- declare_fund_refund  (organisation: rec.organization_id)
CREATE OR REPLACE FUNCTION public.declare_fund_refund(p_request uuid, p_amount numeric, p_returned_on date DEFAULT NULL::date, p_method text DEFAULT NULL::text, p_reference text DEFAULT NULL::text, p_notes text DEFAULT NULL::text, p_evidence_path text DEFAULT NULL::text, p_evidence_name text DEFAULT NULL::text)
 RETURNS fund_refunds
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  rec public.fund_requests;
  ref public.fund_refunds;
begin
  select * into rec from public.fund_requests where id = p_request for update;
  if rec.id is null or rec.user_id <> auth.uid() then
    raise exception 'Fund request not found';
  end if;
  if rec.status not in ('disbursed', 'partially_retired', 'retirement_submitted') then
    raise exception 'Refunds can only be declared while an advance is open';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'Amount returned must be greater than zero';
  end if;
  if p_evidence_path is not null and split_part(p_evidence_path, '/', 2) <> rec.id::text then
    raise exception 'Evidence file does not belong to this request';
  end if;

  insert into public.fund_refunds (organization_id, request_id, amount, received_on, method, reference, notes,
                                   direction, status, declared_by, declared_at, recorded_by, evidence_path, evidence_name)
  values (rec.organization_id, rec.id, round(p_amount, 2), coalesce(p_returned_on, current_date),
          nullif(trim(coalesce(p_method, '')), ''), nullif(trim(coalesce(p_reference, '')), ''), nullif(trim(coalesce(p_notes, '')), ''),
          'refund', 'declared', auth.uid(), now(), auth.uid(), p_evidence_path, p_evidence_name)
  returning * into ref;
  update public.fund_requests set last_retirement_at = now() where id = rec.id;
  perform public.settle_fund_request(rec.id);

  perform public.log_audit(rec.organization_id, 'funds.refund_declared', 'fund_request', rec.id,
    'Refund of ' || public.org_currency_symbol(rec.organization_id) || '' || to_char(p_amount, 'FM999,999,999,990.00') || ' declared for ' || rec.request_number,
    jsonb_build_object('refund_id', ref.id, 'amount', p_amount, 'method', p_method, 'reference', p_reference));
  perform public.notify_fund_managers(rec.id, 'funds.refund_declared',
    'Refund of ' || public.org_currency_symbol(rec.organization_id) || '' || to_char(p_amount, 'FM999,999,999,990.00') || ' declared for ' || rec.request_number || ' — please confirm receipt');
  return ref;
end;
$function$;

-- disburse_fund_request  (organisation: rec.organization_id)
CREATE OR REPLACE FUNCTION public.disburse_fund_request(p_request uuid, p_amount numeric, p_method text DEFAULT NULL::text, p_reference text DEFAULT NULL::text, p_paid_on date DEFAULT NULL::date, p_notes text DEFAULT NULL::text)
 RETURNS fund_requests
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  rec public.fund_requests;
  v_days integer;
begin
  select * into rec from public.fund_requests where id = p_request for update;
  if rec.id is null then
    raise exception 'Fund request not found';
  end if;
  if not public.approval_allows(rec.organization_id, 'fund_finance', auth.uid(), rec.branch_id, rec.user_id) then
    raise exception 'Not permitted' using errcode = '42501';
  end if;
  if rec.status not in ('approved', 'payment_processing') then
    raise exception 'Only approved requests can be paid out';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'Amount paid must be greater than zero';
  end if;
  if p_amount > coalesce(rec.approved_amount, rec.amount) then
    raise exception 'Amount paid cannot be more than the approved amount (%)', coalesce(rec.approved_amount, rec.amount);
  end if;
  if rec.user_id = auth.uid() and not public.fund_self_approval_allowed(rec.id) then
    raise exception 'You cannot pay out your own request';
  end if;

  update public.fund_requests
  set status = 'disbursed', disbursed_amount = round(p_amount, 2), disbursed_at = now(), disbursed_by = auth.uid(),
      payment_date = coalesce(p_paid_on, current_date),
      disbursement_method = nullif(trim(coalesce(p_method, '')), ''),
      disbursement_reference = nullif(trim(coalesce(p_reference, '')), ''),
      disbursement_notes = nullif(trim(coalesce(p_notes, '')), ''),
      updated_at = now()
  where id = rec.id
  returning * into rec;

  select coalesce(retirement_due_days, 14) into v_days from public.fund_settings where organization_id = rec.organization_id;
  perform public.log_audit(rec.organization_id, 'funds.disbursed', 'fund_request', rec.id,
    'Fund request ' || rec.request_number || ' paid out',
    jsonb_build_object('amount', rec.disbursed_amount, 'method', rec.disbursement_method, 'reference', rec.disbursement_reference, 'paid_on', rec.payment_date));
  perform public.notify_user(rec.organization_id, rec.user_id, auth.uid(), 'hr', 'funds.disbursed',
    'fund_request', rec.id,
    'Funds for ' || rec.request_number || ' have been paid out — retire them with receipts within ' || coalesce(v_days, 14) || ' days',
    'info');
  return rec;
end;
$function$;

-- pay_fund_reimbursement  (organisation: rec.organization_id)
CREATE OR REPLACE FUNCTION public.pay_fund_reimbursement(p_claim uuid, p_paid_on date DEFAULT NULL::date, p_method text DEFAULT NULL::text, p_reference text DEFAULT NULL::text, p_notes text DEFAULT NULL::text)
 RETURNS fund_requests
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  claim public.fund_refunds;
  rec public.fund_requests;
begin
  select * into claim from public.fund_refunds where id = p_claim and direction = 'reimbursement' for update;
  if claim.id is null then
    raise exception 'Reimbursement claim not found';
  end if;
  select * into rec from public.fund_requests where id = claim.request_id for update;
  if not public.approval_allows(rec.organization_id, 'fund_finance', auth.uid(), rec.branch_id, rec.user_id) then
    raise exception 'Not permitted' using errcode = '42501';
  end if;
  if rec.user_id = auth.uid() then
    raise exception 'You cannot pay a reimbursement to yourself — another finance manager must';
  end if;
  if claim.status <> 'approved' then
    raise exception 'Only an approved reimbursement can be paid (this one is %)', claim.status;
  end if;

  update public.fund_refunds set status = 'confirmed', confirmed_by = auth.uid(), confirmed_at = now(),
    received_on = coalesce(p_paid_on, current_date),
    method = nullif(trim(coalesce(p_method, '')), ''), reference = nullif(trim(coalesce(p_reference, '')), ''),
    notes = coalesce(nullif(trim(coalesce(p_notes, '')), ''), notes)
  where id = claim.id;
  rec := public.settle_fund_request(rec.id);

  perform public.log_audit(rec.organization_id, 'funds.reimbursed', 'fund_request', rec.id,
    'Reimbursement of ' || public.org_currency_symbol(rec.organization_id) || '' || to_char(claim.approved_amount, 'FM999,999,999,990.00') || ' paid for ' || rec.request_number,
    jsonb_build_object('claim_id', claim.id, 'amount', claim.approved_amount, 'method', p_method, 'reference', p_reference));
  perform public.notify_user(rec.organization_id, rec.user_id, auth.uid(), 'hr', 'funds.reimbursed', 'fund_request', rec.id,
    '' || public.org_currency_symbol(rec.organization_id) || '' || to_char(claim.approved_amount, 'FM999,999,999,990.00') || ' reimbursed to you for ' || rec.request_number, 'info');
  return rec;
end;
$function$;

-- record_fund_refund  (organisation: rec.organization_id)
CREATE OR REPLACE FUNCTION public.record_fund_refund(p_request uuid, p_amount numeric, p_received_on date DEFAULT NULL::date, p_method text DEFAULT NULL::text, p_reference text DEFAULT NULL::text, p_notes text DEFAULT NULL::text)
 RETURNS fund_requests
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  rec public.fund_requests;
  v_open numeric(14,2);
  v_refund uuid;
begin
  select * into rec from public.fund_requests where id = p_request for update;
  if rec.id is null then
    raise exception 'Fund request not found';
  end if;
  if not public.approval_allows(rec.organization_id, 'fund_finance', auth.uid(), rec.branch_id, rec.user_id) then
    raise exception 'Not permitted' using errcode = '42501';
  end if;
  if rec.user_id = auth.uid() then
    raise exception 'You cannot record a refund on your own advance — another finance manager must';
  end if;
  if rec.status not in ('disbursed', 'partially_retired', 'retirement_submitted') then
    raise exception 'Refunds can only be recorded while an advance is still open';
  end if;
  v_open := rec.disbursed_amount - rec.accepted_amount - rec.refunded_amount + rec.reimbursed_amount - rec.pending_refunds;
  if p_amount is null or p_amount <= 0 then
    raise exception 'Refund must be greater than zero';
  end if;
  if p_amount > v_open then
    raise exception 'Refund (%) is more than the unaccounted balance (%) — confirm any declared refunds first', p_amount, greatest(v_open, 0);
  end if;

  insert into public.fund_refunds (organization_id, request_id, amount, received_on, method, reference, notes,
                                   direction, status, declared_by, declared_at, confirmed_by, confirmed_at, recorded_by)
  values (rec.organization_id, rec.id, round(p_amount, 2), coalesce(p_received_on, current_date),
          nullif(trim(coalesce(p_method, '')), ''), nullif(trim(coalesce(p_reference, '')), ''), nullif(trim(coalesce(p_notes, '')), ''),
          'refund', 'confirmed', auth.uid(), now(), auth.uid(), now(), auth.uid())
  returning id into v_refund;
  update public.fund_requests set last_retirement_at = now() where id = rec.id;
  rec := public.settle_fund_request(rec.id);

  perform public.log_audit(rec.organization_id, 'funds.refund_confirmed', 'fund_request', rec.id,
    'Refund of ' || public.org_currency_symbol(rec.organization_id) || '' || to_char(p_amount, 'FM999,999,999,990.00') || ' received and confirmed for ' || rec.request_number,
    jsonb_build_object('refund_id', v_refund, 'amount', p_amount, 'method', p_method, 'reference', p_reference,
                       'outstanding', rec.disbursed_amount - rec.accepted_amount - rec.refunded_amount + rec.reimbursed_amount));
  perform public.notify_user(rec.organization_id, rec.user_id, auth.uid(), 'hr', 'funds.refund_confirmed', 'fund_request', rec.id,
    'Refund of ' || public.org_currency_symbol(rec.organization_id) || '' || to_char(p_amount, 'FM999,999,999,990.00') || ' received for ' || rec.request_number
      || case when rec.status = 'retired' then ' — this advance is fully retired' else '' end,
    'info');
  return rec;
end;
$function$;

-- review_retirement_items  (organisation: rec.organization_id)
CREATE OR REPLACE FUNCTION public.review_retirement_items(p_request uuid, p_decisions jsonb)
 RETURNS fund_requests
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  rec public.fund_requests;
  d jsonb;
  it public.fund_retirement_items;
  v_accept numeric(14,2) := 0;
  v_reject numeric(14,2) := 0;
  v_return integer := 0;
begin
  select * into rec from public.fund_requests where id = p_request for update;
  if rec.id is null then
    raise exception 'Fund request not found';
  end if;
  if not public.approval_allows(rec.organization_id, 'fund_finance', auth.uid(), rec.branch_id, rec.user_id) then
    raise exception 'Not permitted' using errcode = '42501';
  end if;
  if rec.user_id = auth.uid() then
    raise exception 'You cannot verify expenses on your own advance';
  end if;
  if jsonb_typeof(p_decisions) <> 'array' or jsonb_array_length(p_decisions) = 0 then
    raise exception 'No decisions given';
  end if;

  for d in select * from jsonb_array_elements(p_decisions) loop
    select * into it from public.fund_retirement_items
    where id = (d->>'id')::uuid and request_id = rec.id for update;
    if it.id is null then
      raise exception 'Expense line not found on this request';
    end if;
    if it.review_status <> 'submitted' then
      raise exception 'Line "%" is not awaiting verification', it.description;
    end if;
    if d->>'decision' not in ('accept', 'reject', 'return') then
      raise exception 'Unknown decision for "%"', it.description;
    end if;
    if d->>'decision' in ('reject', 'return') and coalesce(trim(d->>'comment'), '') = '' then
      raise exception 'Give a reason for "%"', it.description;
    end if;
    update public.fund_retirement_items set
      review_status = case d->>'decision' when 'accept' then 'accepted' when 'reject' then 'rejected' else 'draft' end,
      reviewed_at = now(), reviewed_by = auth.uid(),
      review_comment = nullif(trim(coalesce(d->>'comment', '')), '')
    where id = it.id;
    if d->>'decision' = 'accept' then v_accept := v_accept + it.amount;
    elsif d->>'decision' = 'reject' then v_reject := v_reject + it.amount;
    else v_return := v_return + 1; end if;
  end loop;

  update public.fund_requests set retirement_reviewed_by = auth.uid(), retirement_reviewed_at = now() where id = rec.id;
  rec := public.settle_fund_request(rec.id);

  perform public.log_audit(rec.organization_id, 'funds.expenses_verified', 'fund_request', rec.id,
    'Expenses reviewed for ' || rec.request_number || ': ' || public.org_currency_symbol(rec.organization_id) || '' || to_char(v_accept, 'FM999,999,999,990.00') || ' verified'
      || case when v_reject > 0 then ', ' || public.org_currency_symbol(rec.organization_id) || '' || to_char(v_reject, 'FM999,999,999,990.00') || ' rejected' else '' end
      || case when v_return > 0 then ', ' || v_return || ' returned for correction' else '' end,
    jsonb_build_object('verified', v_accept, 'rejected', v_reject, 'returned', v_return, 'decisions', p_decisions,
                       'outstanding', rec.disbursed_amount - rec.accepted_amount - rec.refunded_amount + rec.reimbursed_amount));
  perform public.notify_user(rec.organization_id, rec.user_id, auth.uid(), 'hr', 'funds.expenses_verified', 'fund_request', rec.id,
    'Finance reviewed your expenses for ' || rec.request_number
      || case when rec.status = 'retired' then ' — fully retired'
              when rec.disbursed_amount - rec.accepted_amount - rec.refunded_amount + rec.reimbursed_amount > 0
                then ' — ' || public.org_currency_symbol(rec.organization_id) || '' || to_char(rec.disbursed_amount - rec.accepted_amount - rec.refunded_amount + rec.reimbursed_amount, 'FM999,999,999,990.00') || ' still to account for'
              else '' end,
    'info');
  return rec;
end;
$function$;

-- run_retirement_overdue_reminders  (organisation: r.organization_id)
CREATE OR REPLACE FUNCTION public.run_retirement_overdue_reminders()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  r record;
  v_n integer := 0;
  v_owed numeric(14,2);
  v_mgr uuid;
  v_title text;
begin
  for r in
    select * from public.fund_requests
    where status in ('disbursed', 'partially_retired')
      and retirement_due_date is not null and retirement_due_date < current_date
      and (last_overdue_notice_on is null or last_overdue_notice_on < current_date)
  loop
    v_owed := r.disbursed_amount - r.accepted_amount - r.refunded_amount + r.reimbursed_amount;
    continue when v_owed <= 0;
    v_title := 'Retirement overdue: ' || r.request_number || ' — ' || public.org_currency_symbol(r.organization_id) || '' || to_char(v_owed, 'FM999,999,999,990.00')
      || ' unaccounted for since ' || to_char(r.retirement_due_date, 'DD Mon');
    perform public.notify_user(r.organization_id, r.user_id, null, 'hr', 'funds.retirement_overdue', 'fund_request', r.id, v_title, 'warning');
    perform public.notify_user(r.organization_id, m.user_id, null, 'hr', 'funds.retirement_overdue', 'fund_request', r.id, v_title, 'info')
    from public.memberships m
    where m.organization_id = r.organization_id and m.status = 'active' and m.user_id <> r.user_id
      and public.approval_allows(r.organization_id, 'fund_finance', m.user_id, r.branch_id, r.user_id)
      and public.member_has_branch_access(r.organization_id, m.user_id, r.branch_id);
    select mgr.user_id into v_mgr
    from public.employees e join public.employees mgr on mgr.id = e.manager_employee_id
    where e.organization_id = r.organization_id and e.user_id = r.user_id;
    if v_mgr is not null and v_mgr <> r.user_id then
      perform public.notify_user(r.organization_id, v_mgr, null, 'hr', 'funds.retirement_overdue', 'fund_request', r.id, v_title, 'info');
    end if;
    update public.fund_requests set last_overdue_notice_on = current_date where id = r.id;
    v_n := v_n + 1;
  end loop;
  return v_n;
end;
$function$;

-- submit_fund_retirement  (organisation: rec.organization_id)
CREATE OR REPLACE FUNCTION public.submit_fund_retirement(p_request uuid, p_note text DEFAULT NULL::text)
 RETURNS fund_requests
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  rec public.fund_requests;
  v_count integer;
  v_batch numeric(14,2);
begin
  select * into rec from public.fund_requests where id = p_request for update;
  if rec.id is null or rec.user_id <> auth.uid() then
    raise exception 'Fund request not found';
  end if;
  if rec.status not in ('disbursed', 'partially_retired', 'retirement_submitted') then
    raise exception 'There is nothing to retire on this request right now';
  end if;
  select count(*), coalesce(sum(amount), 0) into v_count, v_batch
  from public.fund_retirement_items where request_id = rec.id and review_status = 'draft';
  if v_count = 0 then
    raise exception 'Add at least one expense line before submitting';
  end if;

  update public.fund_retirement_items set review_status = 'submitted', submitted_at = now(), review_comment = null
  where request_id = rec.id and review_status = 'draft';
  update public.fund_requests set retirement_note = nullif(trim(coalesce(p_note, '')), ''),
    retirement_submitted_at = now(), last_retirement_at = now()
  where id = rec.id;
  rec := public.settle_fund_request(rec.id);

  perform public.log_audit(rec.organization_id, 'funds.retirement_submitted', 'fund_request', rec.id,
    'Expenses submitted for ' || rec.request_number || ': ' || v_count || ' line' || case when v_count = 1 then '' else 's' end
      || ', ' || public.org_currency_symbol(rec.organization_id) || '' || to_char(v_batch, 'FM999,999,999,990.00'),
    jsonb_build_object('batch', v_batch, 'lines', v_count, 'note', p_note));
  perform public.notify_fund_managers(rec.id, 'funds.retirement_submitted',
    'Expenses for ' || rec.request_number || ' are waiting for verification');
  return rec;
end;
$function$;

-- track_expense_created  (organisation: new.organization_id)
CREATE OR REPLACE FUNCTION public.track_expense_created()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare actor_name text;
begin
  if new.matter_id is null then return new; end if;
  select full_name into actor_name from public.profiles where id = coalesce(new.created_by, auth.uid());
  insert into public.matter_events (organization_id, matter_id, actor_id, kind, summary, metadata)
  values (new.organization_id, new.matter_id, coalesce(new.created_by, auth.uid()), 'expense_created',
    coalesce(actor_name, 'Someone') || ' logged an expense: ' || public.org_currency_symbol(new.organization_id) || '' || new.amount || ' — ' || new.description,
    jsonb_build_object('expense_id', new.id, 'amount', new.amount));
  return new;
end $function$;

-- track_expense_deleted  (organisation: old.organization_id)
CREATE OR REPLACE FUNCTION public.track_expense_deleted()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare actor_name text;
begin
  if old.matter_id is null then return old; end if;
  if not exists (select 1 from public.organizations where id = old.organization_id)
     or not exists (select 1 from public.matters where id = old.matter_id) then
    return old;
  end if;
  select full_name into actor_name from public.profiles where id = auth.uid();
  insert into public.matter_events (organization_id, matter_id, actor_id, kind, summary, metadata)
  values (old.organization_id, old.matter_id, auth.uid(), 'expense_deleted',
    coalesce(actor_name, 'Someone') || ' deleted an expense: ' || public.org_currency_symbol(old.organization_id) || '' || old.amount || ' — ' || old.description,
    jsonb_build_object('expense_id', old.id, 'amount', old.amount));
  return old;
end $function$;

-- track_expense_invoiced  (organisation: new.organization_id)
CREATE OR REPLACE FUNCTION public.track_expense_invoiced()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare actor_name text; inv_number text;
begin
  if new.matter_id is null or not new.invoiced or old.invoiced then return new; end if;
  select full_name into actor_name from public.profiles where id = auth.uid();
  select invoice_number into inv_number from public.invoices where id = new.invoice_id;
  insert into public.matter_events (organization_id, matter_id, actor_id, kind, summary, metadata)
  values (new.organization_id, new.matter_id, auth.uid(), 'expense_invoiced',
    coalesce(actor_name, 'Someone') || ' included the expense ' || public.org_currency_symbol(new.organization_id) || '' || new.amount || ' — ' || new.description
      || ' in Invoice ' || coalesce(inv_number, ''),
    jsonb_build_object('expense_id', new.id, 'invoice_id', new.invoice_id));
  return new;
end $function$;

-- track_expense_updated  (organisation: new.organization_id)
CREATE OR REPLACE FUNCTION public.track_expense_updated()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare actor_name text;
begin
  if new.matter_id is null then return new; end if;
  -- Skip when nothing a person would call "an edit" changed — e.g. the
  -- invoiced/invoice_id flip generate_invoice() makes gets its own,
  -- differently-worded event via track_expense_invoiced below.
  if new.amount is not distinct from old.amount
     and new.description is not distinct from old.description
     and new.category is not distinct from old.category
     and new.expense_date is not distinct from old.expense_date
     and new.matter_id is not distinct from old.matter_id
     and new.billable is not distinct from old.billable then
    return new;
  end if;
  select full_name into actor_name from public.profiles where id = auth.uid();
  insert into public.matter_events (organization_id, matter_id, actor_id, kind, summary, metadata)
  values (
    new.organization_id, new.matter_id, auth.uid(), 'expense_updated',
    case when new.amount is distinct from old.amount
      then coalesce(actor_name, 'Someone') || ' updated an expense — amount changed from ' || public.org_currency_symbol(new.organization_id) || '' || old.amount || ' to ' || public.org_currency_symbol(new.organization_id) || '' || new.amount
      else coalesce(actor_name, 'Someone') || ' updated an expense: ' || new.description
    end,
    jsonb_build_object('expense_id', new.id, 'from_amount', old.amount, 'to_amount', new.amount));
  return new;
end $function$;

-- track_payment_deleted  (organisation: old.organization_id)
CREATE OR REPLACE FUNCTION public.track_payment_deleted()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare actor_name text; m_id uuid;
begin
  if not exists (select 1 from public.organizations where id = old.organization_id)
     or not exists (select 1 from public.invoices where id = old.invoice_id) then
    return old;
  end if;
  select matter_id into m_id from public.invoices where id = old.invoice_id;
  if m_id is null then return old; end if;
  select full_name into actor_name from public.profiles where id = auth.uid();
  insert into public.matter_events (organization_id, matter_id, actor_id, kind, summary, metadata)
  values (old.organization_id, m_id, auth.uid(), 'payment_deleted',
    coalesce(actor_name, 'Someone') || ' deleted payment ' || old.payment_number || ' — ' || public.org_currency_symbol(old.organization_id) || '' || old.amount,
    jsonb_build_object('payment_id', old.id, 'amount', old.amount));
  return old;
end $function$;

-- track_payment_recorded  (organisation: new.organization_id)
CREATE OR REPLACE FUNCTION public.track_payment_recorded()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare actor_name text; inv_number text; m_id uuid;
begin
  select invoice_number, matter_id into inv_number, m_id from public.invoices where id = new.invoice_id;
  if m_id is null then return new; end if;
  select full_name into actor_name from public.profiles where id = coalesce(new.created_by, auth.uid());
  insert into public.matter_events (organization_id, matter_id, actor_id, kind, summary, metadata)
  values (new.organization_id, m_id, coalesce(new.created_by, auth.uid()), 'payment_recorded',
    coalesce(actor_name, 'Someone') || ' recorded a payment of ' || public.org_currency_symbol(new.organization_id) || '' || new.amount || ' on Invoice ' || coalesce(inv_number, '')
      || ' (Receipt ' || new.receipt_number || ')',
    jsonb_build_object('payment_id', new.id, 'invoice_id', new.invoice_id, 'amount', new.amount, 'receipt_number', new.receipt_number));
  return new;
end $function$;

-- track_payment_updated  (organisation: new.organization_id)
CREATE OR REPLACE FUNCTION public.track_payment_updated()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare actor_name text; m_id uuid;
begin
  if new.amount is not distinct from old.amount
     and new.method is not distinct from old.method
     and new.reference is not distinct from old.reference
     and new.paid_at is not distinct from old.paid_at then
    return new;
  end if;
  select matter_id into m_id from public.invoices where id = new.invoice_id;
  if m_id is null then return new; end if;
  select full_name into actor_name from public.profiles where id = auth.uid();
  insert into public.matter_events (organization_id, matter_id, actor_id, kind, summary, metadata)
  values (new.organization_id, m_id, auth.uid(), 'payment_updated',
    coalesce(actor_name, 'Someone') || ' edited payment ' || new.payment_number
      || ' — amount changed from ' || public.org_currency_symbol(new.organization_id) || '' || old.amount || ' to ' || public.org_currency_symbol(new.organization_id) || '' || new.amount,
    jsonb_build_object('payment_id', new.id, 'from_amount', old.amount, 'to_amount', new.amount));
  return new;
end $function$;

-- verify_fund_refund  (organisation: rec.organization_id)
CREATE OR REPLACE FUNCTION public.verify_fund_refund(p_refund uuid, p_confirm boolean, p_reason text DEFAULT NULL::text, p_allow_excess boolean DEFAULT false)
 RETURNS fund_requests
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  ref public.fund_refunds;
  rec public.fund_requests;
  v_open numeric(14,2);
begin
  select * into ref from public.fund_refunds where id = p_refund for update;
  if ref.id is null then
    raise exception 'Refund not found';
  end if;
  select * into rec from public.fund_requests where id = ref.request_id for update;
  if not public.approval_allows(rec.organization_id, 'fund_finance', auth.uid(), rec.branch_id, rec.user_id) then
    raise exception 'Not permitted' using errcode = '42501';
  end if;
  if rec.user_id = auth.uid() then
    raise exception 'You cannot verify a refund on your own advance';
  end if;
  if ref.status <> 'declared' then
    raise exception 'This refund has already been %', ref.status;
  end if;
  if not p_confirm and coalesce(trim(p_reason), '') = '' then
    raise exception 'Give a reason for rejecting the refund';
  end if;

  if p_confirm then
    -- What's still unaccounted for once already-confirmed money is counted.
    v_open := rec.disbursed_amount - rec.accepted_amount - rec.refunded_amount + rec.reimbursed_amount;
    if ref.amount > v_open and not p_allow_excess then
      raise exception 'This refund (%) is more than the unaccounted balance (%). Confirm it as an exception with a reason if the money was genuinely received.', ref.amount, greatest(v_open, 0);
    end if;
    if ref.amount > v_open and coalesce(trim(p_reason), '') = '' then
      raise exception 'Give a reason for accepting a refund above the balance';
    end if;
    update public.fund_refunds set status = 'confirmed', confirmed_by = auth.uid(), confirmed_at = now(),
      is_exception = ref.amount > v_open, exception_reason = case when ref.amount > v_open then trim(p_reason) end
    where id = ref.id;
  else
    update public.fund_refunds set status = 'rejected', confirmed_by = auth.uid(), confirmed_at = now(), rejection_reason = trim(p_reason)
    where id = ref.id;
  end if;

  rec := public.settle_fund_request(rec.id);
  perform public.log_audit(rec.organization_id, case when p_confirm then 'funds.refund_confirmed' else 'funds.refund_rejected' end,
    'fund_request', rec.id,
    'Refund of ' || public.org_currency_symbol(rec.organization_id) || '' || to_char(ref.amount, 'FM999,999,999,990.00') || case when p_confirm then ' confirmed' else ' rejected' end || ' for ' || rec.request_number,
    jsonb_build_object('refund_id', ref.id, 'amount', ref.amount, 'reason', p_reason, 'exception', p_confirm and ref.amount > coalesce(v_open, 0),
                       'outstanding', rec.disbursed_amount - rec.accepted_amount - rec.refunded_amount + rec.reimbursed_amount));
  perform public.notify_user(rec.organization_id, rec.user_id, auth.uid(), 'hr',
    case when p_confirm then 'funds.refund_confirmed' else 'funds.refund_rejected' end, 'fund_request', rec.id,
    case when p_confirm then 'Your refund of ' || public.org_currency_symbol(rec.organization_id) || '' || to_char(ref.amount, 'FM999,999,999,990.00') || ' for ' || rec.request_number || ' was confirmed'
         else 'Your refund declaration for ' || rec.request_number || ' was rejected: ' || trim(p_reason) end,
    'info');
  return rec;
end;
$function$;

-- waive_fund_reimbursement  (organisation: rec.organization_id)
CREATE OR REPLACE FUNCTION public.waive_fund_reimbursement(p_request uuid, p_note text DEFAULT NULL::text)
 RETURNS fund_requests
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  rec public.fund_requests;
  v_amount numeric(14,2);
begin
  select * into rec from public.fund_requests where id = p_request for update;
  if rec.id is null or rec.user_id <> auth.uid() then
    raise exception 'Fund request not found';
  end if;
  if rec.status not in ('partially_retired', 'retirement_submitted', 'disbursed') then
    raise exception 'This advance is not open';
  end if;
  v_amount := public.fund_claimable(rec.id);
  if v_amount <= 0 then
    raise exception 'There is no overspend left to waive';
  end if;

  insert into public.fund_refunds (organization_id, request_id, amount, received_on, notes, direction, status,
                                   declared_by, declared_at, recorded_by)
  values (rec.organization_id, rec.id, v_amount, current_date,
          coalesce(nullif(trim(coalesce(p_note, '')), ''), 'Employee chose not to be reimbursed'),
          'reimbursement', 'waived', auth.uid(), now(), auth.uid());
  update public.fund_requests set last_retirement_at = now() where id = rec.id;
  rec := public.settle_fund_request(rec.id);

  perform public.log_audit(rec.organization_id, 'funds.reimbursement_waived', 'fund_request', rec.id,
    '' || public.org_currency_symbol(rec.organization_id) || '' || to_char(v_amount, 'FM999,999,999,990.00') || ' spent above the advance on ' || rec.request_number
      || ' — employee chose not to be reimbursed',
    jsonb_build_object('amount', v_amount, 'note', p_note));
  if rec.status = 'retired' then
    perform public.notify_fund_managers(rec.id, 'funds.retirement_complete',
      rec.request_number || ' is fully accounted for — ready to close');
  end if;
  return rec;
end;
$function$;

-- withdraw_fund_refund  (organisation: rec.organization_id)
CREATE OR REPLACE FUNCTION public.withdraw_fund_refund(p_refund uuid)
 RETURNS fund_requests
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  ref public.fund_refunds;
  rec public.fund_requests;
begin
  select * into ref from public.fund_refunds where id = p_refund for update;
  if ref.id is null then
    raise exception 'Record not found';
  end if;
  select * into rec from public.fund_requests where id = ref.request_id for update;
  if rec.user_id <> auth.uid() or ref.declared_by is distinct from auth.uid() then
    raise exception 'You can only withdraw something you submitted';
  end if;
  if ref.status not in ('declared', 'claimed') then
    raise exception 'This has already been %', ref.status;
  end if;
  update public.fund_refunds set status = 'withdrawn' where id = ref.id;
  rec := public.settle_fund_request(rec.id);
  perform public.log_audit(rec.organization_id,
    case when ref.direction = 'reimbursement' then 'funds.reimbursement_withdrawn' else 'funds.refund_withdrawn' end, 'fund_request', rec.id,
    case when ref.direction = 'reimbursement' then 'Reimbursement claim' else 'Refund declaration' end
      || ' of ' || public.org_currency_symbol(rec.organization_id) || '' || to_char(ref.amount, 'FM999,999,999,990.00') || ' withdrawn by the employee',
    jsonb_build_object('refund_id', ref.id, 'amount', ref.amount));
  return rec;
end;
$function$;

-- withdraw_retirement_item  (organisation: rec.organization_id)
CREATE OR REPLACE FUNCTION public.withdraw_retirement_item(p_item uuid)
 RETURNS fund_requests
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  it public.fund_retirement_items;
  rec public.fund_requests;
begin
  select * into it from public.fund_retirement_items where id = p_item for update;
  if it.id is null then
    raise exception 'Expense not found';
  end if;
  select * into rec from public.fund_requests where id = it.request_id for update;
  if rec.user_id <> auth.uid() then
    raise exception 'You can only withdraw your own expenses';
  end if;
  if it.review_status <> 'submitted' then
    raise exception 'Only an expense still waiting for verification can be withdrawn';
  end if;
  update public.fund_retirement_items set review_status = 'draft', submitted_at = null where id = it.id;
  rec := public.settle_fund_request(rec.id);
  perform public.log_audit(rec.organization_id, 'funds.expense_withdrawn', 'fund_request', rec.id,
    'Expense "' || it.description || '" (' || public.org_currency_symbol(rec.organization_id) || '' || to_char(it.amount, 'FM999,999,999,990.00') || ') withdrawn from verification by the employee',
    jsonb_build_object('item_id', it.id, 'amount', it.amount));
  return rec;
end;
$function$;

-- Past entries written for non-naira firms get the right sign too.
update public.matter_events e set summary = replace(e.summary, '₦', public.org_currency_symbol(e.organization_id))
 where e.summary like '%₦%'
   and e.organization_id in (select id from public.organizations where upper(coalesce(nullif(settings->>'currency', ''), 'NGN')) <> 'NGN');
update public.notifications n set title = replace(n.title, '₦', public.org_currency_symbol(n.organization_id))
 where n.title like '%₦%'
   and n.organization_id in (select id from public.organizations where upper(coalesce(nullif(settings->>'currency', ''), 'NGN')) <> 'NGN');
update public.audit_logs a set summary = replace(a.summary, '₦', public.org_currency_symbol(a.organization_id))
 where a.summary like '%₦%'
   and a.organization_id in (select id from public.organizations where upper(coalesce(nullif(settings->>'currency', ''), 'NGN')) <> 'NGN');
