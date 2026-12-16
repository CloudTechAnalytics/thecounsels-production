-- ============================================================================
-- Migration 0232 — Partner links and online agreement.
--
-- No more paper forms:
--  * Every referral partner has a personal link (/refer/<code>). A partner
--    opens it on their phone, fills in the firm, and the referral lands in
--    Referral Partners as "awaiting acknowledgement", attributed to them and
--    timestamped (clause 7.6: first to register wins).
--  * /partners/join: someone reads the Referral Partnership Agreement, fills
--    in their details and bank account and signs by typing their name. That
--    creates a PENDING partner; the owner approves (countersigns) it, which
--    activates their link and emails it to them.
--
-- The public pages call the partner-portal Edge Function (service role,
-- origin allow-list, rate limits, optional Cloudflare Turnstile). The
-- portal_* functions below are service-role only — the browser can never
-- call them directly. Admin decisions stay owner/administrator only.
-- ============================================================================

-- ── Partners: online signing, approval, personal link ──────────────────────
alter table growth.partners drop constraint if exists partners_status_check;
alter table growth.partners
  add constraint partners_status_check check (status in ('pending', 'active', 'paused', 'ended', 'rejected'));

alter table growth.partners
  add column if not exists link_code text,
  add column if not exists link_active boolean not null default true,
  add column if not exists source text not null default 'admin' check (source in ('admin', 'online')),
  add column if not exists agreement_version text,
  add column if not exists signed_name text,
  add column if not exists signed_at timestamptz,
  add column if not exists signed_ip_hash text,
  add column if not exists approved_at timestamptz,
  add column if not exists approved_by uuid references public.profiles(id) on delete set null,
  add column if not exists reject_reason text;

create or replace function growth.new_link_code()
returns text
language sql
volatile
as $$
  select substr(md5(gen_random_uuid()::text || clock_timestamp()::text), 1, 12);
$$;

update growth.partners set link_code = growth.new_link_code() where link_code is null;
alter table growth.partners alter column link_code set default growth.new_link_code();
alter table growth.partners alter column link_code set not null;
create unique index if not exists partners_link_code_key on growth.partners (link_code);

alter table growth.referrals
  add column if not exists source text not null default 'admin' check (source in ('admin', 'link'));

-- Rate-limit log for the public pages (hashed IP only; purged after 7 days).
create table if not exists growth.portal_hits (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('refer', 'apply')),
  ip_hash text not null,
  partner_id uuid references growth.partners(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists portal_hits_ip_idx on growth.portal_hits (kind, ip_hash, created_at desc);
alter table growth.portal_hits enable row level security;
revoke all on growth.portal_hits from public, anon, authenticated;
grant all on growth.portal_hits to service_role;

-- ── Public: who owns this link? ────────────────────────────────────────────
create or replace function growth.portal_partner(p_code text)
returns jsonb
language sql
stable
security definer
set search_path = growth, public
as $$
  select case when p.id is null then jsonb_build_object('ok', false)
              else jsonb_build_object('ok', true, 'first_name', split_part(trim(p.full_name), ' ', 1)) end
    from (select 1) x
    left join growth.partners p on p.link_code = lower(trim(p_code)) and p.status = 'active' and p.link_active;
$$;

-- ── Public: a partner registers a firm through their link ──────────────────
create or replace function growth.portal_refer(p_code text, p_form jsonb, p_ip_hash text)
returns jsonb
language plpgsql
security definer
set search_path = growth, public
as $$
declare
  v_partner growth.partners;
  v_name text := nullif(trim(p_form->>'firm_name'), '');
  v_firm uuid;
  v_lead uuid;
  v_contact uuid;
  v_email text;
  v_ref growth.referrals;
  v_known boolean := false;
  v_notes text;
begin
  select * into v_partner from growth.partners
   where link_code = lower(trim(p_code)) and status = 'active' and link_active;
  if v_partner.id is null then return jsonb_build_object('status', 'invalid_link'); end if;

  if (select count(*) from growth.portal_hits where kind = 'refer' and ip_hash = p_ip_hash and created_at > now() - interval '1 hour') >= 15
     or (select count(*) from growth.referrals where partner_id = v_partner.id and created_at > now() - interval '1 day') >= 30 then
    return jsonb_build_object('status', 'rate_limited');
  end if;
  insert into growth.portal_hits (kind, ip_hash, partner_id) values ('refer', p_ip_hash, v_partner.id);

  if v_name is null or length(v_name) > 200 then return jsonb_build_object('status', 'invalid', 'message', 'Enter the firm''s name'); end if;
  if coalesce((p_form->>'consent')::boolean, false) is not true then
    return jsonb_build_object('status', 'invalid', 'message', 'Confirm the firm has agreed to be contacted');
  end if;
  if coalesce((p_form->>'not_own_firm')::boolean, false) is not true then
    return jsonb_build_object('status', 'invalid', 'message', 'Confirm this is not your own or your family''s firm');
  end if;

  -- Already in our records? Use that firm (the referral trigger adds the
  -- "already a customer / contacted recently" warnings for the owner).
  select id into v_firm from growth.firms where normalized_name = growth.normalize_firm_name(v_name) and archived_at is null
   order by created_at limit 1;
  if v_firm is not null then
    v_known := true;
    select id into v_lead from growth.leads where firm_id = v_firm order by (stage not in ('customer', 'lost', 'disqualified')) desc, created_at desc limit 1;
    if v_lead is not null and exists (select 1 from growth.referrals where lead_id = v_lead and status in ('pending', 'accepted')) then
      return jsonb_build_object('status', 'already_registered');
    end if;
  else
    insert into growth.firms (name, city, country, notes, created_by)
    values (v_name, nullif(trim(p_form->>'city'), ''), nullif(v_partner.country, ''), 'Introduced by referral partner ' || v_partner.full_name, null)
    returning id into v_firm;
  end if;

  v_email := nullif(lower(trim(p_form->>'email')), '');
  if v_email is not null and v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then v_email := null; end if;
  if v_email is not null then
    select id into v_contact from growth.contacts where email = v_email;
  end if;
  if v_contact is null and nullif(trim(p_form->>'contact_name'), '') is not null then
    insert into growth.contacts (firm_id, full_name, job_title, email, phone, source, created_by)
    values (v_firm, left(trim(p_form->>'contact_name'), 200), nullif(trim(p_form->>'contact_role'), ''),
            v_email, nullif(trim(p_form->>'phone'), ''), 'referral', null)
    returning id into v_contact;
  end if;

  if v_lead is null then
    insert into growth.leads (firm_id, primary_contact_id, stage, source, source_detail, created_by)
    values (v_firm, v_contact, 'new', 'referral', 'Referral partner: ' || v_partner.full_name, null)
    returning id into v_lead;
  end if;

  v_notes := concat_ws(E'\n',
    'Sent by the partner through their referral link.',
    case when nullif(trim(p_form->>'staff'), '') is not null then 'Approx. staff: ' || trim(p_form->>'staff') end,
    case when nullif(trim(p_form->>'relationship'), '') is not null then 'How they know the firm: ' || trim(p_form->>'relationship') end,
    case when nullif(trim(p_form->>'conflict'), '') is not null then 'Conflict of interest: ' || trim(p_form->>'conflict') end,
    case when nullif(trim(p_form->>'notes'), '') is not null then 'Notes: ' || trim(p_form->>'notes') end);

  insert into growth.referrals (partner_id, lead_id, registered_at, prospect_consented, notes, source, created_by)
  values (v_partner.id, v_lead, now(), true, left(v_notes, 5000), 'link', null)
  returning * into v_ref;

  return jsonb_build_object('status', case when v_known then 'registered_known' else 'registered' end,
    'referral_id', v_ref.id, 'firm_name', v_name, 'partner_name', v_partner.full_name, 'partner_email', v_partner.email,
    'warnings', to_jsonb(v_ref.warnings));
end;
$$;

-- ── Public: someone applies and signs the agreement online ─────────────────
create or replace function growth.portal_apply(p_form jsonb, p_ip_hash text, p_agreement_version text)
returns jsonb
language plpgsql
security definer
set search_path = growth, public
as $$
declare
  v_name text := nullif(trim(p_form->>'full_name'), '');
  v_email text := nullif(lower(trim(p_form->>'email')), '');
  v_signed text := nullif(trim(p_form->>'signed_name'), '');
  v_country text := nullif(trim(p_form->>'country'), '');
  v_code text;
  v_id uuid;
begin
  if (select count(*) from growth.portal_hits where kind = 'apply' and ip_hash = p_ip_hash and created_at > now() - interval '1 hour') >= 5 then
    return jsonb_build_object('status', 'rate_limited');
  end if;
  insert into growth.portal_hits (kind, ip_hash) values ('apply', p_ip_hash);

  if v_name is null or length(v_name) > 200 then return jsonb_build_object('status', 'invalid', 'message', 'Enter your full name'); end if;
  if v_email is null or v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then return jsonb_build_object('status', 'invalid', 'message', 'Enter a valid email address'); end if;
  if nullif(trim(p_form->>'phone'), '') is null then return jsonb_build_object('status', 'invalid', 'message', 'Enter your phone number'); end if;
  if coalesce((p_form->>'agree')::boolean, false) is not true then return jsonb_build_object('status', 'invalid', 'message', 'Tick the box to accept the agreement'); end if;
  if v_signed is null or lower(regexp_replace(v_signed, '\s+', ' ', 'g')) <> lower(regexp_replace(v_name, '\s+', ' ', 'g')) then
    return jsonb_build_object('status', 'invalid', 'message', 'Type your full name exactly as above to sign');
  end if;

  if exists (select 1 from growth.partners where lower(email) = v_email and status in ('pending', 'active', 'paused')) then
    return jsonb_build_object('status', 'exists');
  end if;

  -- Country is stored as an ISO code on partners; the form sends a name.
  insert into growth.partners (full_name, email, phone, address, bank_name, account_name, account_number, status, source,
                               agreement_version, signed_name, signed_at, signed_ip_hash, notes, created_by)
  values (v_name, v_email, trim(p_form->>'phone'), nullif(trim(p_form->>'address'), ''),
          nullif(trim(p_form->>'bank_name'), ''), nullif(trim(p_form->>'account_name'), ''), nullif(trim(p_form->>'account_number'), ''),
          'pending', 'online', p_agreement_version, v_signed, now(), p_ip_hash,
          case when v_country is not null then 'Country: ' || v_country end, null)
  returning id, link_code into v_id, v_code;

  return jsonb_build_object('status', 'applied', 'partner_id', v_id, 'full_name', v_name, 'email', v_email);
end;
$$;

revoke all on function growth.portal_partner(text) from public, anon, authenticated;
revoke all on function growth.portal_refer(text, jsonb, text) from public, anon, authenticated;
revoke all on function growth.portal_apply(jsonb, text, text) from public, anon, authenticated;
grant execute on function growth.portal_partner(text) to service_role;
grant execute on function growth.portal_refer(text, jsonb, text) to service_role;
grant execute on function growth.portal_apply(jsonb, text, text) to service_role;

-- ── Admin: approve (countersign) or reject an online application ───────────
create or replace function growth.decide_partner(p_partner uuid, p_approve boolean, p_reason text default null)
returns growth.partners
language plpgsql
security definer
set search_path = growth, public
as $$
declare
  v growth.partners;
begin
  if not growth.can_admin() then
    raise exception 'Only a platform owner or administrator can approve partners' using errcode = '42501';
  end if;
  update growth.partners
     set status = case when p_approve then 'active' else 'rejected' end,
         approved_at = case when p_approve then now() end,
         approved_by = case when p_approve then auth.uid() end,
         agreement_signed_on = case when p_approve then coalesce(agreement_signed_on, signed_at::date, current_date) else agreement_signed_on end,
         reject_reason = case when p_approve then null else nullif(trim(p_reason), '') end,
         link_active = p_approve
   where id = p_partner and status = 'pending'
  returning * into v;
  if v.id is null then raise exception 'This application has already been decided'; end if;
  return v;
end;
$$;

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
  update growth.partners set link_code = growth.new_link_code(), link_active = true where id = p_partner returning link_code into v_code;
  if v_code is null then raise exception 'Partner not found'; end if;
  return v_code;
end;
$$;

revoke all on function growth.decide_partner(uuid, boolean, text) from public, anon;
revoke all on function growth.reset_partner_link(uuid) from public, anon;
grant execute on function growth.decide_partner(uuid, boolean, text) to authenticated, service_role;
grant execute on function growth.reset_partner_link(uuid) to authenticated, service_role;

-- Purge the rate-limit log after a week.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('growth-portal-hits-purge', '40 3 * * *', $c$delete from growth.portal_hits where created_at < now() - interval '7 days'$c$);
  end if;
end $$;

notify pgrst, 'reload schema';
