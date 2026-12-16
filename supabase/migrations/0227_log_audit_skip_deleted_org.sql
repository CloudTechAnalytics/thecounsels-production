-- 0227 — Permanently deleting an organisation from Trash failed with
--   insert or update on table "audit_logs" violates foreign key constraint
--   "audit_logs_organization_id_fkey"
--
-- Deleting the organisation cascades to its child rows. Row-level audit
-- triggers on those children (first hit: audit_document_template on
-- document_templates, migration 0190) then call log_audit() for an
-- organisation that is already gone, and the audit_logs foreign key rejects
-- the row, so the whole delete is rolled back.
--
-- Fix it once, in log_audit(): when the organisation no longer exists there
-- is nothing to log against (its audit_logs rows are being deleted with it),
-- so return without inserting. Same signature and body otherwise.

create or replace function public.log_audit(
  p_org uuid,
  p_action text,
  p_entity_type text default null::text,
  p_entity_id uuid default null::uuid,
  p_summary text default null::text,
  p_metadata jsonb default '{}'::jsonb,
  p_platform boolean default false,
  p_actor_id uuid default null::uuid,
  p_branch_id uuid default null::uuid
)
returns public.audit_logs
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  rec public.audit_logs;
begin
  if p_org is not null and not exists (select 1 from public.organizations where id = p_org) then
    return null;
  end if;

  insert into public.audit_logs (organization_id, actor_id, action, entity_type, entity_id, summary, metadata, is_platform_action, branch_id)
  values (p_org, coalesce(p_actor_id, auth.uid()), p_action, p_entity_type, p_entity_id, p_summary, coalesce(p_metadata, '{}'::jsonb), p_platform, p_branch_id)
  returning * into rec;
  return rec;
end;
$function$;
