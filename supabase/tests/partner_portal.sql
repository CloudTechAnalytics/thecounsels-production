-- Partner links + online agreement (0232). TESTING ONLY — rolled back by the
-- final raise. Expect "RESULTS: ... failures=0".
do $$
declare
  v_admin uuid := (select id from public.profiles where is_platform_admin and coalesce(platform_role, 'admin') in ('owner', 'admin') limit 1);
  v_user uuid := (select id from public.profiles where not coalesce(is_platform_admin, false) limit 1);
  r jsonb; v_pid uuid; v_code text; v_known text; v_p growth.partners; log text := ''; fails int := 0;
  form jsonb := '{"full_name":"Zz Ada Test","email":"zz.ada.test@example.com","phone":"+1 555 0100","country":"United States","agree":true,"signed_name":"zz ada  test","bank_name":"Chase","account_name":"Ada Test","account_number":"000123"}';
begin
  -- apply
  r := growth.portal_apply(form, 'iphash-1', 'RPA-2026-12');
  if r->>'status' = 'applied' then log := log || ' apply=ok'; v_pid := (r->>'partner_id')::uuid; else fails := fails + 1; log := log || ' apply=' || r::text; end if;
  r := growth.portal_apply(form, 'iphash-1', 'RPA-2026-12');
  if r->>'status' = 'exists' then log := log || ' dup_apply=blocked'; else fails := fails + 1; log := log || ' dup_apply=' || (r->>'status'); end if;
  r := growth.portal_apply(form || '{"email":"zz.other@example.com","signed_name":"Someone Else"}', 'iphash-2', 'RPA-2026-12');
  if r->>'status' = 'invalid' then log := log || ' bad_signature=blocked'; else fails := fails + 1; log := log || ' bad_signature=' || (r->>'status'); end if;

  select link_code into v_code from growth.partners where id = v_pid;
  r := growth.portal_partner(v_code);
  if (r->>'ok')::boolean = false then log := log || ' pending_link=closed'; else fails := fails + 1; log := log || ' pending_link=OPEN'; end if;

  -- approve as admin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  v_p := growth.decide_partner(v_pid, true, null);
  reset role;
  if v_p.status = 'active' and v_p.agreement_signed_on is not null then log := log || ' approve=ok'; else fails := fails + 1; log := log || ' approve=' || v_p.status; end if;
  r := growth.portal_partner(v_code);
  if (r->>'ok')::boolean and r->>'first_name' = 'Zz' then log := log || ' link_open=ok'; else fails := fails + 1; log := log || ' link=' || r::text; end if;

  -- refer a new firm, then the same firm again
  r := growth.portal_refer(v_code, '{"firm_name":"Zz Brand New Law LLP","city":"Austin","contact_name":"Bo Smith","contact_role":"Partner","email":"bo@zzbrandnew.example","consent":true,"not_own_firm":true}', 'iphash-3');
  if r->>'status' = 'registered' then log := log || ' refer_new=ok'; else fails := fails + 1; log := log || ' refer_new=' || r::text; end if;
  r := growth.portal_refer(v_code, '{"firm_name":"ZZ BRAND NEW LAW","consent":true,"not_own_firm":true}', 'iphash-3');
  if r->>'status' = 'already_registered' then log := log || ' refer_again=blocked'; else fails := fails + 1; log := log || ' refer_again=' || (r->>'status'); end if;

  -- a firm already in Growth (no live referral)
  select f.name into v_known from growth.firms f
   where not exists (select 1 from growth.leads l join growth.referrals x on x.lead_id = l.id where l.firm_id = f.id) limit 1;
  if v_known is not null then
    r := growth.portal_refer(v_code, jsonb_build_object('firm_name', v_known, 'consent', true, 'not_own_firm', true), 'iphash-3');
    if r->>'status' = 'registered_known' then log := log || ' refer_known=flagged'; else fails := fails + 1; log := log || ' refer_known=' || (r->>'status'); end if;
  end if;

  r := growth.portal_refer(v_code, '{"firm_name":"X","consent":false,"not_own_firm":true}', 'iphash-3');
  if r->>'status' = 'invalid' then log := log || ' no_consent=blocked'; else fails := fails + 1; log := log || ' no_consent=' || (r->>'status'); end if;
  r := growth.portal_refer('nope12345678', '{"firm_name":"X","consent":true,"not_own_firm":true}', 'iphash-3');
  if r->>'status' = 'invalid_link' then log := log || ' bad_code=blocked'; else fails := fails + 1; log := log || ' bad_code=' || (r->>'status'); end if;

  update growth.partners set link_active = false where id = v_pid;
  r := growth.portal_refer(v_code, '{"firm_name":"Zz Another","consent":true,"not_own_firm":true}', 'iphash-3');
  if r->>'status' = 'invalid_link' then log := log || ' link_off=blocked'; else fails := fails + 1; log := log || ' link_off=' || (r->>'status'); end if;

  -- the browser (any signed-in user) cannot call the portal functions
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_user, 'role', 'authenticated')::text, true);
  begin
    perform growth.portal_apply(form, 'x', 'v');
    fails := fails + 1; log := log || ' browser_apply=ALLOWED';
  exception when others then log := log || ' browser_apply=blocked'; end;
  begin
    perform growth.decide_partner(v_pid, true, null);
    fails := fails + 1; log := log || ' user_approve=ALLOWED';
  exception when others then log := log || ' user_approve=blocked'; end;
  reset role;

  raise exception 'RESULTS:% failures=%', log, fails;
end $$;
