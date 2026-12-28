-- 0260 — Live updates everywhere.
--
-- Before: only 7 tables were published to Supabase Realtime, so most screens
-- (including "waiting for the firm to let you in") needed a refresh.
--
-- Now: when a row changes in a firm's table, the database sends a tiny
-- private broadcast "something changed in <table>" to that firm's channel
-- (topic org:<firm id>). Console tables (firms, subscriptions, requests,
-- staff access, the Sales & Growth CRM…) also signal the `platform` channel.
-- The app then refetches what is on screen. No row data is ever sent — only
-- the table name and the kind of change.
--
-- Who may listen (RLS on realtime.messages):
--   org:<id>  → members of that firm, or staff with a live session (is_org_member, 0255)
--   platform  → platform staff
--
-- One signal per firm + table per transaction (bulk imports send one), and a
-- failed broadcast never fails the write.

-- ── Who may join a channel ─────────────────────────────────────────────────
create or replace function public.realtime_topic_allowed(p_topic text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_org uuid;
begin
  if auth.uid() is null or p_topic is null then
    return false;
  end if;
  if p_topic = 'platform' then
    return public.is_platform_staff();
  end if;
  if p_topic like 'org:%' then
    begin
      v_org := substr(p_topic, 5)::uuid;
    exception when others then
      return false;
    end;
    return public.is_org_member(v_org);
  end if;
  return false;
end;
$$;
revoke execute on function public.realtime_topic_allowed(text) from public, anon;
grant execute on function public.realtime_topic_allowed(text) to authenticated;

drop policy if exists counsel_live_updates_receive on realtime.messages;
create policy counsel_live_updates_receive on realtime.messages
  for select to authenticated
  using (realtime.messages.extension = 'broadcast' and public.realtime_topic_allowed(realtime.topic()));

-- ── The signal ─────────────────────────────────────────────────────────────
-- TG_ARGV[0]: where the firm id is — 'org' (organization_id column), 'id'
--             (the organizations table itself) or 'none'.
-- TG_ARGV[1]: 'platform' to also signal the console.
create or replace function public.signal_live_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row jsonb;
  v_org text;
  v_topic text;
  v_flag text;
  v_payload jsonb;
begin
  begin
    v_row := to_jsonb(coalesce(new, old));
    v_org := case tg_argv[0] when 'org' then v_row ->> 'organization_id' when 'id' then v_row ->> 'id' else null end;
    v_payload := jsonb_build_object('table', tg_table_name, 'op', lower(tg_op));

    foreach v_topic in array array_remove(array[
      case when v_org is not null then 'org:' || v_org end,
      case when tg_argv[1] = 'platform' then 'platform' end
    ], null) loop
      -- once per topic + table per transaction
      v_flag := 'counsel_live.t' || md5(v_topic || '/' || tg_table_schema || '.' || tg_table_name);
      if coalesce(current_setting(v_flag, true), '') <> '1' then
        perform set_config(v_flag, '1', true);
        perform realtime.send(v_payload, 'changed', v_topic, true);
      end if;
    end loop;
  exception when others then
    raise warning 'live update signal failed on %: %', tg_table_name, sqlerrm;
  end;
  return null;
end;
$$;
revoke execute on function public.signal_live_update() from public, anon, authenticated;

-- ── Attach it ──────────────────────────────────────────────────────────────
do $$
declare
  t record;
  -- Firm tables that don't need it: logs, per-user chat/notification tables
  -- (they have their own live feeds), personal AI chats and number counters.
  skip text[] := array[
    'client_error_logs', 'notification_log', 'notifications', 'channel_messages', 'direct_messages',
    'assistant_conversations', 'assistant_messages', 'matter_ai_chat_messages', 'pricing_signals',
    'billing_counters', 'employee_counters', 'fund_request_counters', 'invoice_counters', 'matter_counters',
    'roles'
  ];
  -- Firm tables the console also shows.
  console text[] := array[
    'subscriptions', 'memberships', 'subscription_payments', 'subscription_requests', 'support_sessions',
    'support_tickets', 'transfer_requests', 'organization_feature_overrides', 'audit_logs'
  ];
  growth_skip text[] := array['portal_hits', 'email_events'];
begin
  -- Every public table with an organization_id.
  for t in
    select c.table_name::text as name
      from information_schema.columns c
      join pg_class k on k.relname = c.table_name and k.relnamespace = 'public'::regnamespace and k.relkind = 'r'
     where c.table_schema = 'public' and c.column_name = 'organization_id'
       and c.table_name <> all (skip)
  loop
    execute format('drop trigger if exists live_update on public.%I', t.name);
    execute format(
      'create trigger live_update after insert or update or delete on public.%I for each row execute function public.signal_live_update(%L, %L)',
      t.name, 'org', case when t.name = any (console) then 'platform' else '' end);
  end loop;

  -- The firms table itself.
  drop trigger if exists live_update on public.organizations;
  create trigger live_update after insert or update or delete on public.organizations
    for each row execute function public.signal_live_update('id', 'platform');

  -- Console-only tables without an organization_id.
  for t in
    select table_name::text as name from information_schema.tables
     where table_schema = 'public' and table_type = 'BASE TABLE'
       and table_name in ('subscription_requests', 'support_ticket_messages', 'plans', 'plan_prices', 'platform_settings', 'registration_settings')
       and not exists (select 1 from information_schema.columns c
                        where c.table_schema = 'public' and c.table_name = tables.table_name and c.column_name = 'organization_id')
  loop
    execute format('drop trigger if exists live_update on public.%I', t.name);
    execute format('create trigger live_update after insert or update or delete on public.%I for each row execute function public.signal_live_update(%L, %L)',
      t.name, 'none', 'platform');
  end loop;

  -- The Sales & Growth CRM (console only).
  for t in
    select table_name::text as name from information_schema.tables
     where table_schema = 'growth' and table_type = 'BASE TABLE' and table_name <> all (growth_skip)
  loop
    execute format('drop trigger if exists live_update on growth.%I', t.name);
    execute format('create trigger live_update after insert or update or delete on growth.%I for each row execute function public.signal_live_update(%L, %L)',
      t.name, 'none', 'platform');
  end loop;
end;
$$;
