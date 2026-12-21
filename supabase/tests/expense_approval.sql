-- Expense approval (0237) — runs as the demo firm's real roles, then rolls back.
-- Needs the "Adeyemi & Partners (Demo)" firm (slug adeyemi-partners-demo).
-- Run:  supabase db query --remote=<ref> --yes -f supabase/tests/expense_approval.sql
do $$
declare
  v_org uuid := (select id from public.organizations where slug = 'adeyemi-partners-demo');
  v_mp uuid := (select id from public.profiles where email = 'adeyemi.mp@demo.thecounsels.org');
  v_as uuid := (select id from public.profiles where email = 'adeyemi.associate@demo.thecounsels.org');
  v_fi uuid := (select id from public.profiles where email = 'adeyemi.finance@demo.thecounsels.org');
  v_matter uuid;
  e1 uuid; e2 uuid; st text; ok int := 0; fails text := ''; n int;
begin
  -- a matter the associate works on
  select m.id into v_matter from public.matters m join public.matter_assignments a on a.matter_id = m.id
   where m.organization_id = v_org and a.user_id = v_as and m.status not in ('closed', 'won', 'lost') limit 1;

  perform set_config('role', 'authenticated', true);

  -- 1. Associate logs an expense (even asking for 'approved') -> pending
  perform set_config('request.jwt.claims', json_build_object('sub', v_as, 'role', 'authenticated')::text, true);
  insert into public.expenses (organization_id, matter_id, user_id, created_by, amount, description, billable, approval_status)
  values (v_org, v_matter, v_as, v_as, 25000, 'TEST filing fee', true, 'approved') returning id into e1;
  select approval_status into st from public.expenses where id = e1;
  if st = 'pending' then ok := ok + 1; else fails := fails || ' 1:' || st; end if;

  -- 2. Associate can't set the status directly
  begin update public.expenses set approval_status = 'approved' where id = e1; fails := fails || ' 2:updated';
  exception when others then ok := ok + 1; end;

  -- 3. Associate can't approve (no invoices.manage)
  begin perform public.review_expenses(array[e1], true, null); fails := fails || ' 3:approved';
  exception when others then ok := ok + 1; end;

  -- 4. Finance: reject without a reason fails
  perform set_config('request.jwt.claims', json_build_object('sub', v_fi, 'role', 'authenticated')::text, true);
  begin perform public.review_expenses(array[e1], false, ''); fails := fails || ' 4:rejected';
  exception when others then ok := ok + 1; end;

  -- 5. Finance rejects with a reason -> rejected; associate is notified
  n := public.review_expenses(array[e1], false, 'No receipt attached');
  select approval_status into st from public.expenses where id = e1;
  if n = 1 and st = 'rejected' then ok := ok + 1; else fails := fails || ' 5:' || st; end if;

  -- 6. Pending/rejected expense can't be marked invoiced
  begin update public.expenses set invoiced = true where id = e1; fails := fails || ' 6:invoiced';
  exception when others then ok := ok + 1; end;

  -- 7. Associate resubmits -> pending
  perform set_config('request.jwt.claims', json_build_object('sub', v_as, 'role', 'authenticated')::text, true);
  perform public.resubmit_expense(e1);
  select approval_status into st from public.expenses where id = e1;
  if st = 'pending' then ok := ok + 1; else fails := fails || ' 7:' || st; end if;

  -- 8. Finance approves -> approved
  perform set_config('request.jwt.claims', json_build_object('sub', v_fi, 'role', 'authenticated')::text, true);
  perform public.review_expenses(array[e1], true, null);
  select approval_status into st from public.expenses where id = e1;
  if st = 'approved' then ok := ok + 1; else fails := fails || ' 8:' || st; end if;

  -- 9. Associate edits the amount -> back to pending
  perform set_config('request.jwt.claims', json_build_object('sub', v_as, 'role', 'authenticated')::text, true);
  update public.expenses set amount = 30000 where id = e1;
  select approval_status into st from public.expenses where id = e1;
  if st = 'pending' then ok := ok + 1; else fails := fails || ' 9:' || st; end if;

  -- 10. Finance can't approve their own expense
  perform set_config('request.jwt.claims', json_build_object('sub', v_fi, 'role', 'authenticated')::text, true);
  insert into public.expenses (organization_id, matter_id, user_id, created_by, amount, description, billable)
  values (v_org, v_matter, v_fi, v_fi, 5000, 'TEST courier', true) returning id into e2;
  begin perform public.review_expenses(array[e2], true, null); fails := fails || ' 10:self-approved';
  exception when others then ok := ok + 1; end;

  -- 11. The Managing Partner (firm owner) approves both in one go
  perform set_config('request.jwt.claims', json_build_object('sub', v_mp, 'role', 'authenticated')::text, true);
  n := public.review_expenses(array[e1, e2], true, null);
  if n = 2 then ok := ok + 1; else fails := fails || ' 11:' || n; end if;

  -- 12. Notifications reached the associate
  perform set_config('role', 'postgres', true);
  select count(*) into n from public.notifications where user_id = v_as and entity_id = e1;
  if n >= 2 then ok := ok + 1; else fails := fails || ' 12:' || n; end if;

  raise exception 'RESULTS: % of 12 passed%', ok, case when fails = '' then '' else ' | FAILED:' || fails end;
end $$;
