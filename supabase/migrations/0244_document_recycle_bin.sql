-- Recycle bin for documents.
-- "Delete" now moves a document to the bin (deleted_at is set). Binned documents
-- are hidden from every normal read by the select policy, so lists, search,
-- counts, reports and the assistant all skip them without any app changes.
-- From the bin a document can be restored, or deleted forever. Anything left
-- in the bin for 30 days is deleted forever by a nightly job.

alter table public.documents
  add column if not exists deleted_at timestamptz,
  add column if not exists deleted_by uuid references public.profiles(id) on delete set null;

create index if not exists idx_documents_bin on public.documents (organization_id, deleted_at) where deleted_at is not null;

-- Same access rule as the delete policy: permission + matter access + open matter / branch.
create or replace function public.document_can_delete(p_doc public.documents)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.has_permission(p_doc.organization_id, 'documents.delete')
     and (
       (p_doc.matter_id is not null and public.has_matter_access(p_doc.matter_id) and public.matter_is_open(p_doc.matter_id))
       or (p_doc.matter_id is null and (p_doc.branch_id is null or public.user_has_branch_access(p_doc.organization_id, p_doc.branch_id)))
     );
$$;
revoke all on function public.document_can_delete(public.documents) from public, anon;
grant execute on function public.document_can_delete(public.documents) to authenticated;

-- Hide binned documents from normal reads.
drop policy if exists "documents_select" on public.documents;
create policy "documents_select" on public.documents
  for select using (
    deleted_at is null
    and public.has_permission(organization_id, 'documents.view')
    and (
      (matter_id is not null and public.has_matter_access(matter_id))
      or (matter_id is null and (branch_id is null or public.user_has_branch_access(organization_id, branch_id)))
    )
  );

-- Move to the bin.
create or replace function public.trash_document(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare d public.documents;
begin
  select * into d from public.documents where id = p_id and deleted_at is null;
  if not found then raise exception 'Document not found'; end if;
  if not public.document_can_delete(d) then raise exception 'You do not have permission to delete this document'; end if;
  update public.documents set deleted_at = now(), deleted_by = auth.uid() where id = p_id;
  insert into public.audit_logs (organization_id, actor_id, action, entity_type, entity_id, summary)
  values (d.organization_id, auth.uid(), 'document.trashed', 'document', d.id, 'Moved ' || d.display_name || ' to the recycle bin');
end;
$$;

-- Bring back from the bin.
create or replace function public.restore_document(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare d public.documents;
begin
  select * into d from public.documents where id = p_id and deleted_at is not null;
  if not found then raise exception 'Document is not in the recycle bin'; end if;
  if not public.document_can_delete(d) then raise exception 'You do not have permission to restore this document'; end if;
  update public.documents set deleted_at = null, deleted_by = null where id = p_id;
  insert into public.audit_logs (organization_id, actor_id, action, entity_type, entity_id, summary)
  values (d.organization_id, auth.uid(), 'document.restored', 'document', d.id, 'Restored ' || d.display_name || ' from the recycle bin');
end;
$$;

-- Delete forever (only from the bin). Returns the storage path so the app can remove the file.
create or replace function public.purge_document(p_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare d public.documents;
begin
  select * into d from public.documents where id = p_id and deleted_at is not null;
  if not found then raise exception 'Document is not in the recycle bin'; end if;
  if not public.document_can_delete(d) then raise exception 'You do not have permission to delete this document'; end if;
  delete from public.documents where id = p_id;
  insert into public.audit_logs (organization_id, actor_id, action, entity_type, entity_id, summary)
  values (d.organization_id, auth.uid(), 'document.deleted', 'document', d.id, 'Deleted ' || d.display_name || ' forever');
  return d.storage_path;
end;
$$;

-- What the caller can see in the bin.
create or replace function public.list_document_bin(p_org uuid)
returns table (
  id uuid, display_name text, category text, size_bytes bigint, mime_type text, storage_path text,
  matter_id uuid, matter_number text, matter_title text,
  deleted_at timestamptz, deleted_by_name text, purge_on timestamptz, can_restore boolean
)
language sql
stable
security definer
set search_path = public
as $$
  select d.id, d.display_name, d.category, d.size_bytes::bigint, d.mime_type, d.storage_path,
         d.matter_id, m.matter_number, m.title,
         d.deleted_at, p.full_name, d.deleted_at + interval '30 days', public.document_can_delete(d)
  from public.documents d
  left join public.matters m on m.id = d.matter_id
  left join public.profiles p on p.id = d.deleted_by
  where d.organization_id = p_org
    and d.deleted_at is not null
    and public.has_permission(p_org, 'documents.view')
    and (
      (d.matter_id is not null and public.has_matter_access(d.matter_id))
      or (d.matter_id is null and (d.branch_id is null or public.user_has_branch_access(p_org, d.branch_id)))
    )
  order by d.deleted_at desc;
$$;

revoke all on function public.trash_document(uuid) from public, anon;
revoke all on function public.restore_document(uuid) from public, anon;
revoke all on function public.purge_document(uuid) from public, anon;
revoke all on function public.list_document_bin(uuid) from public, anon;
grant execute on function public.trash_document(uuid) to authenticated;
grant execute on function public.restore_document(uuid) to authenticated;
grant execute on function public.purge_document(uuid) to authenticated;
grant execute on function public.list_document_bin(uuid) to authenticated;

-- Nightly: empty anything binned more than 30 days ago (the Edge Function removes
-- the files from storage, then the rows).
create or replace function public.trigger_document_bin_purge()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  base_url text;
  svc_key text;
begin
  if not exists (select 1 from public.documents where deleted_at < now() - interval '30 days') then return; end if;
  select decrypted_secret into base_url from vault.decrypted_secrets where name = 'project_url' limit 1;
  select decrypted_secret into svc_key from vault.decrypted_secrets where name = 'service_role_key' limit 1;
  if base_url is null or svc_key is null then return; end if;
  perform net.http_post(
    url := base_url || '/functions/v1/purge-document-bin',
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || svc_key),
    body := '{}'::jsonb
  );
end;
$$;
revoke all on function public.trigger_document_bin_purge() from public, anon, authenticated;

do $$
begin
  perform cron.unschedule('document-bin-purge') where exists (select 1 from cron.job where jobname = 'document-bin-purge');
  perform cron.schedule('document-bin-purge', '20 3 * * *', 'select public.trigger_document_bin_purge();');
end;
$$;
