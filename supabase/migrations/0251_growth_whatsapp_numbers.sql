-- 0251 — Calls: real WhatsApp numbers, and broken numbers out of the call list.
--
-- Almost every number on the call list is the firm's office line, copied from
-- its website. Office landlines can't receive WhatsApp, and a few numbers are
-- missing digits. So:
--   * growth.leads.whatsapp — the mobile / WhatsApp number the person gave us
--     on a call. The WhatsApp button uses it before the office number.
--   * growth.phone_incomplete(text) — true when a number has the wrong number
--     of digits for its country. Those leave the call list and appear under
--     "Needs a phone number" with the bad number shown, so they get fixed.
--   * growth.set_lead_whatsapp(lead, number) — save (or clear) it.

alter table growth.leads add column if not exists whatsapp text;

-- ── Is this number missing digits? ─────────────────────────────────────────
-- Lengths are the national number after the country code.
create or replace function growth.phone_incomplete(p text)
returns boolean
language plpgsql
immutable
as $$
declare
  d text := regexp_replace(coalesce(p, ''), '\D', '', 'g');
  n text;
begin
  if d = '' then return false; end if;
  -- Written the local way (080…): Nigerian 11-digit numbers are fine.
  if d like '0%' then return length(d) <> 11; end if;

  if d like '234%' then
    n := substr(d, 4);
    if n ~ '^[789][01]' then return length(n) <> 10; end if;   -- mobile: 070/080/081/090/091…
    return length(n) not between 7 and 10;                     -- office lines
  elsif d ~ '^(233|254|250|260|255|256|263)' then
    return length(d) - 3 <> 9;                                 -- Ghana, Kenya, Rwanda, Zambia, Tanzania, Uganda, Zimbabwe
  elsif d like '267%' then
    return length(d) - 3 not in (7, 8);                        -- Botswana
  elsif d like '27%' then
    return length(d) - 2 <> 9;                                 -- South Africa
  elsif d like '44%' then
    return length(d) - 2 not in (9, 10);                       -- United Kingdom
  elsif d like '1%' then
    return length(d) <> 11;                                    -- US / Canada
  end if;
  return length(d) not between 8 and 15;
end;
$$;
grant execute on function growth.phone_incomplete(text) to authenticated;

-- ── Save the WhatsApp number someone gave us ───────────────────────────────
create or replace function growth.set_lead_whatsapp(p_lead uuid, p_number text)
returns void
language plpgsql
security definer
set search_path = growth, public
as $$
declare
  v text := nullif(trim(coalesce(p_number, '')), '');
begin
  if not growth.has_access() then raise exception 'Not allowed' using errcode = '42501'; end if;
  if v is not null and (length(regexp_replace(v, '\D', '', 'g')) < 8 or growth.phone_incomplete(v)) then
    raise exception 'That number looks incomplete. Use the full number with the country code, e.g. +234 803 123 4567.';
  end if;
  update growth.leads set whatsapp = v, updated_at = now() where id = p_lead;
  if not found then raise exception 'Lead not found'; end if;
end;
$$;
revoke all on function growth.set_lead_whatsapp(uuid, text) from public, anon;
grant execute on function growth.set_lead_whatsapp(uuid, text) to authenticated;

-- ── Call list: adds whatsapp; numbers missing digits are left out ──────────
drop function if exists growth.call_list(int);
create function growth.call_list(p_limit int default 100)
returns table (
  lead_id uuid,
  firm_name text,
  city text,
  contact_name text,
  job_title text,
  phone text,
  stage text,
  score int,
  reason text,
  priority int,
  due_at timestamptz,
  last_call_at timestamptz,
  last_email_at timestamptz,
  whatsapp text
)
language sql
stable
security definer
set search_path = growth, public
as $$
  with base as (
    select l.id, f.name, f.city, c.full_name, c.job_title, coalesce(c.phone, f.public_phone) as phone, l.stage, l.score, l.whatsapp,
           (select min(x.due_at) from growth.followups x where x.lead_id = l.id and x.status = 'pending' and x.channel = 'phone') as call_due,
           (select max(a.occurred_at) from growth.activities a where a.lead_id = l.id and a.type = 'call') as last_call,
           (select max(a.occurred_at) from growth.activities a where a.lead_id = l.id and a.type = 'email' and a.direction = 'outbound') as last_email,
           (select max(a.occurred_at) from growth.activities a where a.lead_id = l.id and a.direction = 'inbound') as last_inbound
      from growth.leads l
      join growth.firms f on f.id = l.firm_id
      left join growth.contacts c on c.id = l.primary_contact_id
     where growth.has_access()
       and l.stage not in ('customer', 'lost', 'disqualified')
       and coalesce(c.phone, f.public_phone) is not null
       and not growth.phone_incomplete(coalesce(c.phone, f.public_phone))
       and (c.id is null or c.do_not_contact_at is null)
       and not exists (select 1 from growth.suppressions s where s.kind = 'phone' and s.value = coalesce(c.phone, f.public_phone))
  )
  select b.id, b.name, b.city, b.full_name, b.job_title, b.phone, b.stage, b.score,
         case
           when b.call_due < date_trunc('day', now() at time zone 'Africa/Lagos') at time zone 'Africa/Lagos' then 'Call overdue'
           when b.call_due < (date_trunc('day', now() at time zone 'Africa/Lagos') + interval '1 day') at time zone 'Africa/Lagos' then 'Call due today'
           when b.last_email < now() - interval '7 days' and (b.last_inbound is null or b.last_inbound < b.last_email) and b.last_call is null then 'Emailed over a week ago, no reply'
           when b.call_due is not null then 'Call scheduled ' || to_char(b.call_due at time zone 'Africa/Lagos', 'DD Mon')
           when b.last_call is null then 'Never called'
           else 'Called before'
         end,
         case
           when b.call_due < (date_trunc('day', now() at time zone 'Africa/Lagos') + interval '1 day') at time zone 'Africa/Lagos' then 1
           when b.last_email < now() - interval '7 days' and (b.last_inbound is null or b.last_inbound < b.last_email) and b.last_call is null then 2
           when b.call_due is not null then 4
           when b.last_call is null then 3
           else 5
         end as priority,
         b.call_due, b.last_call, b.last_email, b.whatsapp
    from base b
   order by priority, b.call_due nulls last, b.score desc, b.name
   limit least(greatest(p_limit, 1), 500);
$$;
revoke all on function growth.call_list(int) from public, anon;
grant execute on function growth.call_list(int) to authenticated;

-- ── Needs a phone number: no number, or one that is missing digits ─────────
drop function if exists growth.leads_without_phone(int);
create function growth.leads_without_phone(p_limit int default 200)
returns table (lead_id uuid, firm_id uuid, firm_name text, city text, website text, stage text, score int, contact_name text, bad_phone text)
language sql
stable
security definer
set search_path = growth, public
as $$
  select l.id, f.id, f.name, f.city, f.website, l.stage, l.score, c.full_name,
         case when growth.phone_incomplete(coalesce(c.phone, f.public_phone)) then coalesce(c.phone, f.public_phone) end
    from growth.leads l
    join growth.firms f on f.id = l.firm_id
    left join growth.contacts c on c.id = l.primary_contact_id
   where growth.has_access()
     and l.stage not in ('customer', 'lost', 'disqualified')
     and (coalesce(c.phone, f.public_phone) is null or growth.phone_incomplete(coalesce(c.phone, f.public_phone)))
     and (c.id is null or c.do_not_contact_at is null)
   order by l.score desc, f.name
   limit least(greatest(p_limit, 1), 500);
$$;
revoke all on function growth.leads_without_phone(int) from public, anon;
grant execute on function growth.leads_without_phone(int) to authenticated;

notify pgrst, 'reload schema';
