-- 0246 — Referral partners: a sign-up link and short code for firms.
--
-- Each partner gets a short, easy-to-type code (e.g. K7MQ2P). A firm signs
-- up through thecounsels.org/join/<code>, or types the code on the firm
-- setup step, and the referral is recorded and linked to the new firm
-- straight away: no manual "link this sign-up" step. The owner still
-- accepts or declines it as before, and the referral trigger still adds
-- its warnings (already a customer, contacted in the last 90 days, ...).

-- ── Short codes ─────────────────────────────────────────────────────────────
-- No 0/O or 1/I/L, so a code read out over the phone can't be mistyped.
create or replace function growth.new_signup_code()
returns text
language plpgsql
volatile
set search_path = growth, public
as $$
declare
  v_alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  v_code text;
begin
  loop
    select string_agg(substr(v_alphabet, 1 + floor(random() * length(v_alphabet))::int, 1), '')
      into v_code from generate_series(1, 6);
    exit when not exists (select 1 from growth.partners where signup_code = v_code);
  end loop;
  return v_code;
end;
$$;

alter table growth.partners add column if not exists signup_code text;
update growth.partners set signup_code = growth.new_signup_code() where signup_code is null;
alter table growth.partners alter column signup_code set default growth.new_signup_code();
alter table growth.partners alter column signup_code set not null;
create unique index if not exists partners_signup_code_key on growth.partners (signup_code);
comment on column growth.partners.signup_code is
  'Short code a firm enters (or carries in /join/<code>) when it signs up; records the referral automatically (0246).';

-- Normalise what a person typed: "k7m-q2p " -> "K7MQ2P".
create or replace function growth.clean_signup_code(p_code text)
returns text
language sql
immutable
as $$
  select nullif(upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g')), '');
$$;

-- Referrals made this way are marked 'signup'.
alter table growth.referrals drop constraint if exists referrals_source_check;
alter table growth.referrals add constraint referrals_source_check check (source in ('admin', 'link', 'signup'));

-- Replacing a partner's link replaces their sign-up code too.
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
     set link_code = growth.new_link_code(), signup_code = growth.new_signup_code(), link_active = true
   where id = p_partner returning link_code into v_code;
  if v_code is null then raise exception 'Partner not found'; end if;
  return v_code;
end;
$$;

-- ── Check a code while the firm fills in its details ────────────────────────
-- Signed-in users only (the firm setup step). Returns the partner's first
-- name so the form can say "Referred by Ada", nothing else.
create or replace function growth.check_signup_code(p_code text)
returns jsonb
language sql
stable
security definer
set search_path = growth, public
as $$
  select case when p.id is null then jsonb_build_object('ok', false)
              else jsonb_build_object('ok', true, 'first_name', split_part(trim(p.full_name), ' ', 1)) end
    from (select 1) x
    left join growth.partners p
      on p.signup_code = growth.clean_signup_code(p_code) and p.status = 'active' and p.link_active
   where auth.uid() is not null;
$$;

-- ── Record the referral for a firm that has just signed up ──────────────────
-- Called by the new firm's owner straight after register_organization().
-- Never blocks sign-up: every problem comes back as a status, not an error.
create or replace function growth.claim_signup_referral(p_org uuid, p_code text)
returns jsonb
language plpgsql
security definer
set search_path = growth, public
as $$
declare
  v_uid uuid := auth.uid();
  v_org public.organizations;
  v_partner growth.partners;
  v_email text;
  v_name text;
  v_firm uuid;
  v_lead uuid;
  v_stage text;
  v_contact uuid;
  v_ref growth.referrals;
begin
  if v_uid is null then return jsonb_build_object('status', 'not_signed_in'); end if;

  select o.* into v_org from public.organizations o
   where o.id = p_org and o.deleted_at is null
     and exists (select 1 from public.memberships m
                  where m.organization_id = o.id and m.user_id = v_uid and m.is_owner and m.status = 'active');
  if v_org.id is null then return jsonb_build_object('status', 'not_owner'); end if;
  -- Only at sign-up, not weeks later.
  if v_org.created_at < now() - interval '1 day' then return jsonb_build_object('status', 'too_late'); end if;

  select * into v_partner from growth.partners
   where signup_code = growth.clean_signup_code(p_code) and status = 'active' and link_active;
  if v_partner.id is null then return jsonb_build_object('status', 'invalid_code'); end if;

  select lower(email) into v_email from auth.users where id = v_uid;
  if v_partner.email is not null and lower(trim(v_partner.email)) = v_email then
    return jsonb_build_object('status', 'own_firm');
  end if;

  -- Already linked to a referral (a second click, or registered earlier)?
  if exists (select 1 from growth.referrals r join growth.leads l on l.id = r.lead_id
              where l.organization_id = v_org.id and r.status in ('pending', 'accepted')) then
    return jsonb_build_object('status', 'already_registered');
  end if;

  -- The firm may already be in our records (the partner registered it
  -- through their form, or we were already talking to it).
  select f.id into v_firm from growth.firms f
   where f.archived_at is null
     and (f.organization_id = v_org.id
          or (f.organization_id is null
              and (f.normalized_name = growth.normalize_firm_name(v_org.name)
                   or (f.domain is not null and f.domain = growth.domain_of(v_org.website)))))
   order by (f.organization_id = v_org.id) desc nulls last, f.created_at
   limit 1;

  if v_firm is null then
    insert into growth.firms (name, website, organization_id, notes, created_by)
    values (v_org.name, v_org.website, v_org.id, 'Signed up with referral code of ' || v_partner.full_name, null)
    returning id into v_firm;
  else
    update growth.firms set organization_id = v_org.id where id = v_firm and organization_id is null;
  end if;

  select l.id, l.stage into v_lead, v_stage from growth.leads l
   where l.firm_id = v_firm and (l.organization_id is null or l.organization_id = v_org.id)
   order by (l.stage not in ('customer', 'lost', 'disqualified')) desc, l.created_at desc
   limit 1;

  -- Registered by the partner through their form already: just link it.
  if v_lead is not null and exists (select 1 from growth.referrals where lead_id = v_lead and status in ('pending', 'accepted')) then
    update growth.leads set organization_id = v_org.id where id = v_lead and organization_id is null;
    return jsonb_build_object('status', 'already_registered');
  end if;

  if v_lead is null then
    select coalesce(nullif(trim(pr.full_name), ''), v_email) into v_name from public.profiles pr where pr.id = v_uid;
    if v_email is not null then select id into v_contact from growth.contacts where email = v_email; end if;
    if v_contact is null then
      insert into growth.contacts (firm_id, full_name, email, source, created_by)
      values (v_firm, left(coalesce(v_name, v_email, 'Account owner'), 200), v_email, 'signup', null)
      returning id into v_contact;
    end if;
    insert into growth.leads (firm_id, primary_contact_id, stage, source, source_detail, organization_id, created_by)
    values (v_firm, v_contact, 'new', 'referral', 'Referral partner: ' || v_partner.full_name || ' (sign-up code)', v_org.id, null)
    returning id, stage into v_lead, v_stage;
  end if;

  -- The referral trigger checks the partner, duplicates and adds warnings.
  insert into growth.referrals (partner_id, lead_id, registered_at, prospect_consented, notes, source, created_by)
  values (v_partner.id, v_lead, now(), true,
          'The firm signed up with the partner''s referral code (' || v_partner.signup_code || ').', 'signup', null)
  returning * into v_ref;

  -- The firm is on a trial (or paying) now; move the lead on.
  update growth.leads
     set organization_id = v_org.id,
         stage = case when stage in ('customer', 'trial', 'negotiation', 'lost', 'disqualified') then stage else 'trial' end
   where id = v_lead;

  return jsonb_build_object('status', 'registered', 'referral_id', v_ref.id, 'partner_first_name', split_part(trim(v_partner.full_name), ' ', 1));
exception when others then
  -- A referral problem must never undo or block the firm's sign-up.
  return jsonb_build_object('status', 'error', 'message', sqlerrm);
end;
$$;

revoke all on function growth.new_signup_code() from public, anon, authenticated;
revoke all on function growth.check_signup_code(text) from public, anon;
revoke all on function growth.claim_signup_referral(uuid, text) from public, anon;
grant execute on function growth.check_signup_code(text) to authenticated;
grant execute on function growth.claim_signup_referral(uuid, text) to authenticated;
