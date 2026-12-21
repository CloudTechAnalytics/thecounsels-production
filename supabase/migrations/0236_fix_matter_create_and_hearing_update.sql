-- ============================================================================
-- Migration 0236 — Fix: creating a matter, and editing a hearing.
--
-- 1. Creating a matter failed with "new row violates row-level security
--    policy for table matters" (since 0235). The app inserts and reads the
--    new row back in one statement; my_accessible_matter_ids() is evaluated
--    once per statement, before the row exists, so the new matter was not
--    in the set. The creator can now always see a matter they created
--    (still only in firms where they have matters.view) — matter_row_access
--    already treated the creator as having access.
--
-- 2. Editing / rescheduling / cancelling a hearing failed with "function
--    notify_hearing_team(..., text) does not exist": the priority was a CASE
--    of text literals, which does not cast implicitly to the enum.
-- ============================================================================

drop policy if exists "matters_select" on public.matters;
create policy "matters_select" on public.matters
  for select
  using (
    id in (select public.my_accessible_matter_ids())
    or (created_by = (select auth.uid()) and organization_id in (select public.my_permission_orgs('matters.view')))
  );

CREATE OR REPLACE FUNCTION public.track_hearing_modified()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  actor_name text;
  matter_title text;
  matter_number text;
  title text;
  kind text;
  verb text;
  summary text;
  changed boolean := false;
begin
  if new.assigned_lawyer_id is distinct from old.assigned_lawyer_id and new.assigned_lawyer_id is not null
     and new.assigned_lawyer_id <> auth.uid() then
    perform public.notify_user(new.organization_id, new.assigned_lawyer_id, auth.uid(), 'hearings', 'hearing.lawyer_assigned',
      case when new.matter_id is not null then 'matter' else 'hearing' end, coalesce(new.matter_id, new.id),
      'You were assigned to a hearing: "' || new.title || '" at ' || to_char(new.hearing_at, 'FMMon DD, HH24:MI'), 'info');
  end if;

  perform public.dispatch_hearing_reminders_if_due(new.id);

  if new.matter_id is null then return new; end if;

  if new.hearing_at is distinct from old.hearing_at then
    kind := 'hearing_rescheduled'; verb := 'rescheduled'; changed := true;
  elsif new.status = 'cancelled' and old.status is distinct from 'cancelled' then
    kind := 'hearing_cancelled'; verb := 'cancelled'; changed := true;
  elsif new.title is distinct from old.title
     or new.court is distinct from old.court
     or new.judge is distinct from old.judge
     or new.location is distinct from old.location
     or new.type is distinct from old.type
     or new.status is distinct from old.status
     or new.outcome is distinct from old.outcome
     or new.notes is distinct from old.notes
     or new.duration_minutes is distinct from old.duration_minutes
     or new.assigned_lawyer_id is distinct from old.assigned_lawyer_id then
    kind := 'hearing_updated'; verb := 'updated'; changed := true;
  end if;

  if not changed then return new; end if;

  select m.title, m.matter_number into matter_title, matter_number from public.matters m where m.id = new.matter_id;
  select full_name into actor_name from public.profiles where id = auth.uid();
  title := public.hearing_notification_title(verb, actor_name, matter_number, matter_title, new.title, new.hearing_at, new.court);

  summary := case kind
    when 'hearing_rescheduled' then 'Rescheduled hearing: ' || new.title || ' to ' || to_char(new.hearing_at, 'FMMon DD, YYYY HH24:MI')
    when 'hearing_cancelled' then 'Cancelled hearing: ' || new.title || ' (was ' || to_char(old.hearing_at, 'FMMon DD, YYYY HH24:MI') || ')'
    else 'Updated hearing: ' || new.title
  end;

  insert into public.matter_events (organization_id, matter_id, actor_id, kind, summary, metadata)
  values (new.organization_id, new.matter_id, auth.uid(), kind, summary, jsonb_build_object('hearing_id', new.id));

  perform public.notify_hearing_team(new.organization_id, new.id, auth.uid(),
    'hearings', 'hearing.' || replace(kind, 'hearing_', ''), 'matter', new.matter_id, title,
    (case when kind = 'hearing_cancelled' then 'warning' else 'info' end)::public.notification_priority);

  return new;
end $function$;
