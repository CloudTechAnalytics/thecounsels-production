-- Firm country/currency (0229). TESTING ONLY — rolled back by the final raise.
do $$
declare
  v_org uuid; v_mgr uuid; v_other uuid; v_new uuid; v_cur text; log text := ''; fails int := 0;
begin
  -- a firm with someone who can manage settings and someone who can't
  select m.organization_id, m.user_id into v_org, v_mgr
    from public.memberships m
   where m.status = 'active' and public.member_has_permission(m.organization_id, m.user_id, 'organization.manage')
   limit 1;
  select m.user_id into v_other from public.memberships m
   where m.organization_id = v_org and m.status = 'active'
     and not public.member_has_permission(m.organization_id, m.user_id, 'organization.manage')
   limit 1;

  -- new firm: currency comes from the country
  insert into public.organizations (name, slug, settings) values ('Zz US Firm', 'zz-us-firm-' || substr(md5(random()::text), 1, 6), '{"country":"United States"}') returning id into v_new;
  select settings->>'currency' into v_cur from public.organizations where id = v_new;
  if v_cur = 'USD' then log := log || ' new_firm=USD'; else fails := fails + 1; log := log || ' new_firm=' || coalesce(v_cur, 'null'); end if;

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_mgr, 'role', 'authenticated')::text, true);
  perform public.set_firm_region(v_org, 'United Kingdom', 'GBP');
  reset role;
  select settings->>'currency' into v_cur from public.organizations where id = v_org;
  if v_cur = 'GBP' then log := log || ' manager_change=ok'; else fails := fails + 1; log := log || ' manager_change=' || coalesce(v_cur, 'null'); end if;

  if v_other is not null then
    perform set_config('role', 'authenticated', true);
    perform set_config('request.jwt.claims', json_build_object('sub', v_other, 'role', 'authenticated')::text, true);
    begin
      perform public.set_firm_region(v_org, 'Kenya', 'KES');
      fails := fails + 1; log := log || ' member_change=ALLOWED';
    exception when others then log := log || ' member_blocked=ok'; end;
    reset role;
  else
    log := log || ' member_check=skipped(no plain member)';
  end if;

  raise exception 'RESULTS:% failures=%', log, fails;
end $$;
