-- 0247 — Referral partners: a private earnings page, and application checks.
--
-- 1. partners.portal_token: a long secret for thecounsels.org/partner/<token>,
--    the partner's own page (no password): their code and links, referrals,
--    earnings and payouts. Served only through the partner-portal Edge
--    Function (service role) via growth.portal_dashboard.
-- 2. growth.application_checks(partner): automatic checks shown to the owner
--    before approving an online application.

-- ── 1. Private page token ───────────────────────────────────────────────────
create or replace function growth.new_portal_token()
returns text
language sql
volatile
as $$
  select replace(gen_random_uuid()::text, '-', '') || substr(md5(gen_random_uuid()::text || clock_timestamp()::text), 1, 8);
$$;

alter table growth.partners add column if not exists portal_token text;
update growth.partners set portal_token = growth.new_portal_token() where portal_token is null;
alter table growth.partners alter column portal_token set default growth.new_portal_token();
alter table growth.partners alter column portal_token set not null;
create unique index if not exists partners_portal_token_key on growth.partners (portal_token);
comment on column growth.partners.portal_token is
  'Secret for the partner''s own earnings page, /partner/<token> (0247). Replaced with their links.';

-- Replacing a partner's link replaces the code and the page link too.
create or replace function growth.reset_partner_link(p_partner uuid)
returns text
language plpgsql
security definer
set search_path = growth, public
as $$
declare
  v_code text;
begin
  if not growth.can_admin() then
    raise exception 'Only a platform owner or administrator can change partner links' using errcode = '42501';
  end if;
  update growth.partners
     set link_code = growth.new_link_code(), signup_code = growth.new_signup_code(),
         portal_token = growth.new_portal_token(), link_active = true
   where id = p_partner returning link_code into v_code;
  if v_code is null then raise exception 'Partner not found'; end if;
  return v_code;
end;
$$;

-- commission_lines: also callable by the service role, for the partner's page.
create or replace function growth.commission_lines(p_partner uuid default null)
returns table (
  partner_id uuid,
  referral_id uuid,
  lead_id uuid,
  firm_name text,
  payment_id uuid,
  kind text,
  occurred_at timestamptz,
  payment_amount numeric,
  currency text,
  rate numeric,
  commission numeric,
  first_paid_at timestamptz,
  period_ends_at timestamptz
)
language plpgsql
stable
security definer
set search_path = growth, public
as $$
begin
  -- Admins, or the partner-portal Edge Function (service role) building a
  -- partner's own earnings page through growth.portal_dashboard (0247).
  if not (growth.can_admin() or coalesce(auth.role(), '') = 'service_role') then
    raise exception 'Only a platform owner or administrator can see commission' using errcode = '42501';
  end if;

  return query
  with ref as (
    select r.id, r.partner_id, r.lead_id, r.registered_at, r.acknowledged_at, r.commission_cap,
           coalesce(r.commission_rate, p.commission_rate) as rate,
           -- An Enterprise rate (clause 5.5) never raises the ongoing rate.
           least(p.ongoing_rate, coalesce(r.commission_rate, p.commission_rate)) as later_rate,
           p.commission_months, p.conversion_window_months, p.forfeited, p.status as partner_status, p.ended_on,
           l.organization_id, f.name as firm_name
      from growth.referrals r
      join growth.partners p on p.id = r.partner_id
      join growth.leads l on l.id = r.lead_id
      join growth.firms f on f.id = l.firm_id
     where r.status = 'accepted'
       and l.organization_id is not null
       and (p_partner is null or r.partner_id = p_partner)
  ),
  firsts as (
    select ref.*, (
             select min(sp.paid_at) from public.subscription_payments sp
              where sp.organization_id = ref.organization_id and sp.status = 'paid'
                and sp.paid_at >= ref.registered_at
           ) as first_paid
      from ref
  ),
  eligible as (
    select e.*, e.first_paid + make_interval(months => e.commission_months) as period_end
      from firsts e
     where e.first_paid is not null
       and e.first_paid <= coalesce(e.acknowledged_at, e.registered_at) + make_interval(months => e.conversion_window_months)
  ),
  pays as (
    select e.id as referral_id, e.partner_id, e.lead_id, e.firm_name, e.commission_cap,
           e.first_paid, e.period_end,
           sp.id as payment_id, sp.amount, sp.currency, sp.paid_at, sp.status, sp.refunded_at,
           case when sp.paid_at < e.period_end then e.rate else e.later_rate end as pay_rate
      from eligible e
      join public.subscription_payments sp
        on sp.organization_id = e.organization_id
       and sp.paid_at >= e.first_paid
     where not (e.forfeited and e.ended_on is not null and sp.paid_at >= e.ended_on::timestamptz)
       -- First-year payments always count (subject to forfeiture above).
       -- Later payments count only while the partnership is in force.
       and (sp.paid_at < e.period_end
            or not (e.partner_status = 'ended' and e.ended_on is not null and sp.paid_at >= e.ended_on::timestamptz))
  ),
  rated as (
    select pays.*, round(pays.amount * pays.pay_rate / 100, 2) as raw
      from pays
     where pays.pay_rate > 0
  ),
  capped as (
    select rated.*,
           case when rated.commission_cap is null then rated.raw
                else least(rated.raw, greatest(rated.commission_cap - coalesce(sum(rated.raw) over (
                       partition by rated.referral_id order by rated.paid_at, rated.payment_id
                       rows between unbounded preceding and 1 preceding), 0), 0))
           end as earned
      from rated
  )
  select c.partner_id, c.referral_id, c.lead_id, c.firm_name, c.payment_id, 'commission'::text, c.paid_at,
         c.amount, c.currency, c.pay_rate, c.earned, c.first_paid, c.period_end
    from capped c
  union all
  select c.partner_id, c.referral_id, c.lead_id, c.firm_name, c.payment_id, 'clawback'::text, c.refunded_at,
         c.amount, c.currency, c.pay_rate, -c.earned, c.first_paid, c.period_end
    from capped c
   where c.status = 'refunded' and c.earned > 0
  order by 7;
end;
$$;
revoke all on function growth.commission_lines(uuid) from public, anon;
grant execute on function growth.commission_lines(uuid) to authenticated, service_role;


-- ── The partner's page ──────────────────────────────────────────────────────
alter table growth.portal_hits drop constraint if exists portal_hits_kind_check;
alter table growth.portal_hits add constraint portal_hits_kind_check check (kind in ('refer', 'apply', 'dashboard'));

create or replace function growth.portal_dashboard(p_token text, p_ip_hash text)
returns jsonb
language plpgsql
security definer
set search_path = growth, public
as $$
declare
  v growth.partners;
begin
  if (select count(*) from growth.portal_hits where kind = 'dashboard' and ip_hash = p_ip_hash and created_at > now() - interval '1 hour') >= 120 then
    return jsonb_build_object('ok', false, 'status', 'rate_limited');
  end if;
  insert into growth.portal_hits (kind, ip_hash) values ('dashboard', p_ip_hash);

  select * into v from growth.partners
   where portal_token = lower(trim(coalesce(p_token, ''))) and length(trim(coalesce(p_token, ''))) >= 32
     and status in ('active', 'paused', 'ended');
  if v.id is null then return jsonb_build_object('ok', false, 'status', 'not_found'); end if;

  return jsonb_build_object(
    'ok', true,
    'partner', jsonb_build_object(
      'full_name', v.full_name, 'first_name', split_part(trim(v.full_name), ' ', 1), 'status', v.status,
      'commission_rate', v.commission_rate, 'commission_months', v.commission_months, 'ongoing_rate', v.ongoing_rate,
      'conversion_window_months', v.conversion_window_months, 'agreement_signed_on', v.agreement_signed_on,
      'ended_on', v.ended_on, 'link_active', v.link_active,
      'signup_code', case when v.status = 'active' and v.link_active then v.signup_code end,
      'link_code', case when v.status = 'active' and v.link_active then v.link_code end),
    'referrals', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', r.id, 'firm_name', f.name, 'status', r.status, 'registered_at', r.registered_at,
               'acknowledged_at', r.acknowledged_at, 'decline_reason', r.decline_reason, 'source', r.source)
             order by r.registered_at desc)
        from growth.referrals r join growth.leads l on l.id = r.lead_id join growth.firms f on f.id = l.firm_id
       where r.partner_id = v.id), '[]'::jsonb),
    'lines', coalesce((
      select jsonb_agg(jsonb_build_object(
               'referral_id', c.referral_id, 'firm_name', c.firm_name, 'kind', c.kind, 'occurred_at', c.occurred_at,
               'payment_amount', c.payment_amount, 'currency', c.currency, 'rate', c.rate, 'commission', c.commission,
               'first_paid_at', c.first_paid_at, 'period_ends_at', c.period_ends_at)
             order by c.occurred_at)
        from growth.commission_lines(v.id) c), '[]'::jsonb),
    'payouts', coalesce((
      select jsonb_agg(jsonb_build_object('amount', po.amount, 'currency', po.currency, 'paid_on', po.paid_on, 'reference', po.reference)
             order by po.paid_on desc)
        from growth.partner_payouts po where po.partner_id = v.id), '[]'::jsonb));
end;
$$;
revoke all on function growth.portal_dashboard(text, text) from public, anon, authenticated;
grant execute on function growth.portal_dashboard(text, text) to service_role;

-- ── 2. Checks on an online application ──────────────────────────────────────
-- Each check: { level: 'warn' | 'info' | 'ok', text }.
create or replace function growth.application_checks(p_partner uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = growth, public
as $$
declare
  v growth.partners;
  v_phone text;
  v_out jsonb := '[]'::jsonb;
  r record;
begin
  if not growth.can_admin() then
    raise exception 'Only a platform owner or administrator can review applications' using errcode = '42501';
  end if;
  select * into v from growth.partners where id = p_partner;
  if v.id is null then raise exception 'Partner not found'; end if;
  v_phone := right(regexp_replace(coalesce(v.phone, ''), '\D', '', 'g'), 10);

  -- Same person before?
  for r in
    select p.full_name, p.status, p.reject_reason, p.ended_on, p.forfeited, coalesce(p.approved_at, p.created_at) as at
      from growth.partners p
     where p.id <> v.id
       and ((v.email is not null and lower(p.email) = lower(v.email))
            or (length(v_phone) >= 7 and right(regexp_replace(coalesce(p.phone, ''), '\D', '', 'g'), 10) = v_phone))
  loop
    v_out := v_out || jsonb_build_object('level', 'warn', 'text',
      case r.status
        when 'rejected' then 'Applied before and was rejected' || coalesce(' (' || r.reject_reason || ')', '') || '.'
        when 'ended' then 'Was a partner before; that partnership ended' || coalesce(' on ' || to_char(r.ended_on, 'DD Mon YYYY'), '') || case when r.forfeited then ', with commission forfeited (misconduct).' else '.' end
        else 'Same email or phone as another partner: ' || r.full_name || ' (' || r.status || ').'
      end);
  end loop;

  -- Signed from the same network as another applicant or partner?
  for r in
    select p.full_name, p.status from growth.partners p
     where p.id <> v.id and v.signed_ip_hash is not null and p.signed_ip_hash = v.signed_ip_hash
  loop
    v_out := v_out || jsonb_build_object('level', 'info', 'text', 'Signed from the same internet connection as ' || r.full_name || ' (' || r.status || ').');
  end loop;

  -- Works at a firm that uses The Counsel? (Their own firm can't be a referral, clause 7.5.)
  for r in
    select distinct o.name
      from public.profiles pr
      join public.memberships m on m.user_id = pr.id and m.status = 'active'
      join public.organizations o on o.id = m.organization_id and o.deleted_at is null and coalesce(o.organization_type, 'customer') = 'customer'
     where (v.email is not null and lower(pr.email::text) = lower(v.email))
        or (length(v_phone) >= 7 and right(regexp_replace(coalesce(pr.phone, ''), '\D', '', 'g'), 10) = v_phone)
  loop
    v_out := v_out || jsonb_build_object('level', 'info', 'text', 'Has an account at ' || r.name || ', a firm on The Counsel. That firm can''t be one of their referrals (clause 7.5).');
  end loop;

  -- Someone in our sales list?
  for r in
    select distinct f.name, l.stage
      from growth.contacts c join growth.firms f on f.id = c.firm_id
      left join growth.leads l on l.firm_id = f.id
     where (v.email is not null and lower(c.email) = lower(v.email))
        or (length(v_phone) >= 7 and right(regexp_replace(coalesce(c.phone, ''), '\D', '', 'g'), 10) = v_phone)
  loop
    v_out := v_out || jsonb_build_object('level', 'info', 'text', 'A contact at ' || r.name || ' in your sales list' || coalesce(' (stage: ' || r.stage || ')', '') || '.');
  end loop;

  -- Bank details
  if v.bank_name is null or v.account_number is null or v.account_name is null then
    v_out := v_out || jsonb_build_object('level', 'info', 'text', 'Bank details are incomplete. You''ll need them before the first payout, not to approve.');
  elsif growth.normalize_firm_name(v.account_name) is distinct from growth.normalize_firm_name(v.full_name)
        and position(lower(split_part(trim(v.full_name), ' ', 1)) in lower(v.account_name)) = 0 then
    v_out := v_out || jsonb_build_object('level', 'warn', 'text', 'The bank account name (' || v.account_name || ') doesn''t match their name. Ask whose account it is.');
  end if;

  if v.signed_name is not null and lower(regexp_replace(v.signed_name, '\s+', ' ', 'g')) = lower(regexp_replace(v.full_name, '\s+', ' ', 'g')) then
    v_out := v_out || jsonb_build_object('level', 'ok', 'text', 'Signed with their full name, matching the application.');
  end if;
  if not exists (select 1 from jsonb_array_elements(v_out) e where e->>'level' = 'warn') then
    v_out := jsonb_build_array(jsonb_build_object('level', 'ok', 'text', 'No earlier applications, duplicates or bank-name mismatches found.')) || v_out;
  end if;
  return v_out;
end;
$$;
revoke all on function growth.application_checks(uuid) from public, anon;
grant execute on function growth.application_checks(uuid) to authenticated;
-- Column defaults run as the inserting user: an admin adding a partner in
-- Growth needs to be able to run the generators (0246 revoked one too far).
revoke all on function growth.new_portal_token() from public, anon;
revoke all on function growth.new_signup_code() from public, anon;
grant execute on function growth.new_portal_token() to authenticated, service_role;
grant execute on function growth.new_signup_code() to authenticated, service_role;
