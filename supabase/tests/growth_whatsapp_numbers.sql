-- 0251 WhatsApp numbers + incomplete numbers. TESTING ONLY — rolled back by the
-- final raise. Expect "RESULTS: ... failures=0".
do $$
declare
  v_admin uuid := (select id from public.profiles where is_platform_admin and coalesce(platform_role, 'admin') in ('owner', 'admin') limit 1);
  v_user uuid := (select id from public.profiles where not coalesce(is_platform_admin, false) order by created_at desc limit 1);
  v_good uuid; v_bad uuid; f1 uuid; f2 uuid; n int; w text;
  log text := ''; fails int := 0;
begin
  insert into growth.firms (name, public_phone) values ('WA Test Good LLP', '+234 803 123 4567') returning id into f1;
  insert into growth.firms (name, public_phone) values ('WA Test Bad LLP', '+234 803 123 45') returning id into f2;
  insert into growth.leads (firm_id) values (f1) returning id into v_good;
  insert into growth.leads (firm_id) values (f2) returning id into v_bad;

  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  select count(*) into n from growth.call_list(500) c where c.lead_id = v_good;
  if n <> 1 then fails := fails + 1; log := log || ' good_listed=' || n; else log := log || ' good_listed=ok'; end if;
  select count(*) into n from growth.call_list(500) c where c.lead_id = v_bad;
  if n <> 0 then fails := fails + 1; log := log || ' bad_listed=' || n; else log := log || ' bad_off_list=ok'; end if;
  select count(*) into n from growth.leads_without_phone(500) x where x.lead_id = v_bad and x.bad_phone = '+234 803 123 45';
  if n <> 1 then fails := fails + 1; log := log || ' bad_needs=' || n; else log := log || ' bad_in_needs=ok'; end if;

  perform growth.set_lead_whatsapp(v_good, '+234 905 000 1111');
  select c.whatsapp into w from growth.call_list(500) c where c.lead_id = v_good;
  if w is distinct from '+234 905 000 1111' then fails := fails + 1; log := log || ' wa=' || coalesce(w, 'null'); else log := log || ' wa_saved=ok'; end if;
  begin
    perform growth.set_lead_whatsapp(v_good, '+234 905 000');
    fails := fails + 1; log := log || ' short=ALLOWED';
  exception when others then log := log || ' short=blocked'; end;
  perform growth.set_lead_whatsapp(v_good, '');
  select whatsapp into w from growth.leads where id = v_good;
  if w is not null then fails := fails + 1; log := log || ' clear=FAIL'; else log := log || ' clear=ok'; end if;
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', v_user, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  begin
    perform growth.set_lead_whatsapp(v_good, '+234 905 000 1111');
    fails := fails + 1; log := log || ' user=ALLOWED';
  exception when others then log := log || ' user=blocked'; end;
  reset role;

  raise exception 'RESULTS:% failures=%', log, fails;
end $$;
