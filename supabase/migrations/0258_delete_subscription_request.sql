-- ============================================================================
-- 0258 — Platform owners/admins can delete a subscription request (0254).
--
-- Allowed while nothing has been paid: status new, invoiced or declined, and
-- no payment recorded. A paid or active request is tied to money received
-- and the firm's plan, so it stays for the record. Every deletion is written
-- to the platform audit log (number, firm, email, status, invoice).
-- ============================================================================
create or replace function public.platform_delete_subscription_request(p_request uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_req public.subscription_requests;
begin
  if not public.is_platform_admin() then
    raise exception 'Only platform owners and admins can delete a subscription request' using errcode = '42501';
  end if;
  select * into v_req from public.subscription_requests where id = p_request for update;
  if v_req.id is null then raise exception 'Request not found' using errcode = 'P0002'; end if;
  if v_req.status in ('paid', 'active') or v_req.paid_at is not null then
    raise exception 'A payment has been recorded on this request, so it is kept for the record' using errcode = 'P0001';
  end if;

  delete from public.subscription_requests where id = p_request;

  perform public.log_audit(null, 'subscription.request_deleted', 'subscription_request', v_req.id,
    'Subscription request ' || v_req.request_no || ' deleted (' || v_req.firm_name || ')',
    jsonb_build_object('request_no', v_req.request_no, 'firm_name', v_req.firm_name, 'full_name', v_req.full_name,
      'email', v_req.email, 'country', v_req.country, 'status', v_req.status, 'invoice_no', v_req.invoice_no,
      'amount', v_req.amount, 'currency', v_req.currency),
    true);
end;
$$;
revoke all on function public.platform_delete_subscription_request(uuid) from public, anon;
grant execute on function public.platform_delete_subscription_request(uuid) to authenticated;
