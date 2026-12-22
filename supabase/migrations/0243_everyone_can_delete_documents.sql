-- Everyone who can see the firm's documents can also delete them.
-- The delete rules still apply: matter access, branch scope and closed-matter read-only.
insert into public.role_permissions (role_id, permission_id)
select rp.role_id, del.id
from public.role_permissions rp
join public.permissions vw on vw.id = rp.permission_id and vw.key = 'documents.view'
cross join (select id from public.permissions where key = 'documents.delete') del
on conflict do nothing;
