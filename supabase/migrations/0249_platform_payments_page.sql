-- 0249 — Platform Console → Payments: the list of money actually received
-- from firms (the subscription_payments ledger), and deleting a payment that
-- was entered by mistake (owner / administrator only, written to the audit log).
--
-- The Subscriptions page shows what each firm's plan costs; this page shows
-- what each firm has paid. Referral commission is worked out from this list,
-- so deleting a payment also removes the commission it earned.

-- ── The list ────────────────────────────────────────────────────────────────
create or replace function public.platform_payments(p_limit int default 1000)
returns table (
  id uuid,
  organization_id uuid,
  firm_name text,
  amount numeric,
  currency text,
  paid_at timestamptz,
  source text,
  reference text,
  status text,
  refunded_at timestamptz,
  note text,
  plan_name text,
  billing_cycle text,
  recorded_by_name text,
  partner_name text,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.platform_can('billing') then
    raise exception 'Only platform billing staff can see payments' using errcode = '42501';
  end if;
  return query
  select sp.id, sp.organization_id, o.name, sp.amount, sp.currency, sp.paid_at, sp.source, sp.reference,
         sp.status, sp.refunded_at, sp.note, pl.name, sp.billing_cycle, pr.full_name,
         (select p.full_name
            from growth.referrals r
            join growth.leads l on l.id = r.lead_id
            join growth.partners p on p.id = r.partner_id
           where l.organization_id = sp.organization_id and r.status = 'accepted'
           order by r.registered_at limit 1),
         sp.created_at
    from public.subscription_payments sp
    join public.organizations o on o.id = sp.organization_id
    left join public.plans pl on pl.id = sp.plan_id
    left join public.profiles pr on pr.id = sp.created_by
   order by sp.paid_at desc, sp.created_at desc
   limit greatest(1, least(coalesce(p_limit, 1000), 5000));
end;
$$;
revoke all on function public.platform_payments(int) from public, anon;
grant execute on function public.platform_payments(int) to authenticated;

-- ── Delete a payment that didn't happen ─────────────────────────────────────
-- Paystack payments are real money that went through Paystack: those are
-- marked refunded instead (which also claws back commission), never deleted.
create or replace function growth.delete_payment(p_payment uuid, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = growth, public
as $$
declare
  v public.subscription_payments;
begin
  if not growth.can_admin() then
    raise exception 'Only a platform owner or administrator can delete a payment' using errcode = '42501';
  end if;
  select * into v from public.subscription_payments where id = p_payment;
  if not found then raise exception 'Payment not found'; end if;
  if v.source = 'paystack' then
    raise exception 'Paystack payments can''t be deleted. Mark it as refunded instead.';
  end if;
  delete from public.subscription_payments where id = p_payment;
  perform public.log_audit(
    v.organization_id, 'payment.deleted', 'subscription_payment', v.id,
    format('Deleted %s %s payment of %s', v.source, v.currency, v.amount),
    jsonb_build_object('amount', v.amount, 'currency', v.currency, 'paid_at', v.paid_at, 'source', v.source,
                       'note', v.note, 'reason', nullif(trim(p_reason), '')));
end;
$$;
revoke all on function growth.delete_payment(uuid, text) from public, anon;
grant execute on function growth.delete_payment(uuid, text) to authenticated;

notify pgrst, 'reload schema';
