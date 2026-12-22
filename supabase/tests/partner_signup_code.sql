-- Referral sign-up code (0246). TESTING ONLY — everything is rolled back by
-- the final raise. Run:
--   npx -y supabase@latest db query --remote=<testing ref> --yes -f supabase/tests/partner_signup_code.sql
-- Expect "RESULTS: ... failures=0".
do $$
declare
  v_admin uuid := (select id from public.profiles where is_platform_admin and coalesce(platform_role, 'admin') in ('owner', 'admin') limit 1);
  v_owner uuid; v_org uuid; v_email text;
  v_partner uuid; v_partner2 uuid; v_code text; v_code2 text; v_old text;
  r jsonb; v_n int;
  log text := ''; fails int := 0;
begin
  -- a firm and its owner; make the firm brand new and unknown to Growth
  select m.organization_id, m.user_id into v_org, v_owner
    from public.memberships m join public.organizations o on o.id = m.organization_id
   where m.is_owner and m.status = 'active' and o.deleted_at is null and m.user_id <> v_admin
   limit 1;
  select lower(email) into v_email from auth.users where id = v_owner;
  update public.organizations set created_at = now() where id = v_org;
  delete from growth.referrals where lead_id in (select id from growth.leads where organization_id = v_org);
  delete from growth.leads where organization_id = v_org;
  update growth.firms set organization_id = null where organization_id = v_org;

  insert into growth.partners (full_name, email, status) values ('Ada Testpartner', 'ada.partner@example.invalid', 'active')
    returning id, signup_code into v_partner, v_code;
  insert into growth.partners (full_name, email, status) values ('Self Referrer', v_email, 'active')
    returning id, signup_code into v_partner2, v_code2;

  -- 1. codes: six characters, no look-alike letters, unique
  if v_code !~ '^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$' then fails := fails + 1; log := log || ' format=' || v_code; else log := log || ' format=ok'; end if;
  select count(*) into v_n from growth.partners group by signup_code having count(*) > 1 limit 1;
  if coalesce(v_n, 0) > 1 then fails := fails + 1; log := log || ' unique=NO'; else log := log || ' unique=ok'; end if;

  -- as the new firm's owner
  perform set_config('request.jwt.claims', json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);

  -- 2. check: typed in lower case with a dash still works
  r := growth.check_signup_code(lower(substr(v_code, 1, 3)) || '-' || lower(substr(v_code, 4)));
  if (r->>'ok')::boolean is not true or r->>'first_name' <> 'Ada' then fails := fails + 1; log := log || ' check=' || r; else log := log || ' check=ok'; end if;
  r := growth.check_signup_code('ZZZZZZ');
  if (r->>'ok')::boolean then fails := fails + 1; log := log || ' check_bad=ACCEPTED'; else log := log || ' check_bad=ok'; end if;

  -- 3. wrong code, own code
  r := growth.claim_signup_referral(v_org, 'ZZZZZZ');
  if r->>'status' <> 'invalid_code' then fails := fails + 1; log := log || ' bad=' || r; else log := log || ' bad=ok'; end if;
  r := growth.claim_signup_referral(v_org, v_code2);
  if r->>'status' <> 'own_firm' then fails := fails + 1; log := log || ' own=' || r; else log := log || ' own=ok'; end if;

  -- 4. the real thing
  r := growth.claim_signup_referral(v_org, v_code);
  if r->>'status' <> 'registered' then fails := fails + 1; log := log || ' claim=' || r; else log := log || ' claim=ok'; end if;
  reset role;
  select count(*) into v_n from growth.referrals rf join growth.leads l on l.id = rf.lead_id
   where rf.partner_id = v_partner and rf.source = 'signup' and rf.status = 'pending'
     and l.organization_id = v_org and l.stage = 'trial' and l.source = 'referral';
  if v_n <> 1 then fails := fails + 1; log := log || ' linked=' || v_n; else log := log || ' linked=ok'; end if;
  perform set_config('role', 'authenticated', true);

  -- 5. a second try does nothing
  r := growth.claim_signup_referral(v_org, v_code);
  if r->>'status' <> 'already_registered' then fails := fails + 1; log := log || ' again=' || r; else log := log || ' again=ok'; end if;

  -- 6. someone who doesn't own the firm
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  r := growth.claim_signup_referral(v_org, v_code);
  if r->>'status' <> 'not_owner' then fails := fails + 1; log := log || ' stranger=' || r; else log := log || ' stranger=ok'; end if;

  -- 7. too late: the firm signed up more than a day ago
  reset role;
  delete from growth.referrals where partner_id = v_partner;
  update public.organizations set created_at = now() - interval '3 days' where id = v_org;
  perform set_config('request.jwt.claims', json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  r := growth.claim_signup_referral(v_org, v_code);
  if r->>'status' <> 'too_late' then fails := fails + 1; log := log || ' late=' || r; else log := log || ' late=ok'; end if;

  -- 8. replacing the link replaces the code (admin)
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  perform growth.reset_partner_link(v_partner);
  reset role;
  select signup_code into v_old from growth.partners where id = v_partner;
  if v_old = v_code then fails := fails + 1; log := log || ' reset=SAME'; else log := log || ' reset=ok'; end if;

  -- 9. switched-off link: code stops working
  update growth.partners set link_active = false where id = v_partner;
  perform set_config('request.jwt.claims', json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  r := growth.check_signup_code(v_old);
  if (r->>'ok')::boolean then fails := fails + 1; log := log || ' off=ACCEPTED'; else log := log || ' off=ok'; end if;

  raise exception 'RESULTS:% failures=%', log, fails;
end $$;
