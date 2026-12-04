-- Run as a database administrator in the SQL editor.
-- Catalog only. No user rows, vote rows, or credential values are selected.
begin transaction read only;

-- Ownership and role attributes matter because owners and BYPASSRLS roles
-- can bypass ordinary row policies. BYPASSRLS does not confer table grants.
select n.nspname as schema_name,
       c.relname as table_name,
       pg_catalog.pg_get_userbyid(c.relowner) as table_owner,
       c.relrowsecurity as rls_enabled,
       c.relforcerowsecurity as rls_forced
from pg_catalog.pg_class as c
join pg_catalog.pg_namespace as n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relname in ('users', 'votes')
order by c.relname;

select rolname, rolcanlogin, rolinherit, rolsuper, rolbypassrls
from pg_catalog.pg_roles
where rolname in ('anon', 'authenticated', 'service_role', 'authenticator')
order by rolname;

-- Explicit or default table ACLs, including PUBLIC and grant options.
select c.relname as table_name,
       case when acl.grantee = 0 then 'PUBLIC'
            else pg_catalog.pg_get_userbyid(acl.grantee) end as grantee,
       pg_catalog.pg_get_userbyid(acl.grantor) as grantor,
       acl.privilege_type, acl.is_grantable
from pg_catalog.pg_class as c
join pg_catalog.pg_namespace as n on n.oid = c.relnamespace
cross join lateral pg_catalog.aclexplode(
  coalesce(c.relacl, pg_catalog.acldefault('r', c.relowner))
) as acl
where n.nspname = 'public' and c.relname in ('users', 'votes')
order by c.relname, grantee, acl.privilege_type;

-- Explicit column ACLs. A table-level grant can still cover a column that
-- has no explicit column grant. Check the effective results below as well.
select c.relname as table_name, a.attname as column_name,
       case when acl.grantee = 0 then 'PUBLIC'
            else pg_catalog.pg_get_userbyid(acl.grantee) end as grantee,
       pg_catalog.pg_get_userbyid(acl.grantor) as grantor,
       acl.privilege_type, acl.is_grantable
from pg_catalog.pg_class as c
join pg_catalog.pg_namespace as n on n.oid = c.relnamespace
join pg_catalog.pg_attribute as a on a.attrelid = c.oid
cross join lateral pg_catalog.aclexplode(a.attacl) as acl
where n.nspname = 'public' and c.relname in ('users', 'votes')
  and a.attnum > 0 and not a.attisdropped
order by c.relname, a.attnum, grantee, acl.privilege_type;

-- Effective ACL checks include inherited grants and PUBLIC. These results
-- do not predict which rows RLS policies will allow.
select c.relname as table_name, r.rolname as role_name,
       pg_catalog.has_schema_privilege(r.oid, n.oid, 'USAGE') as schema_usage,
       pg_catalog.has_table_privilege(r.oid, c.oid, 'SELECT') as can_select,
       pg_catalog.has_table_privilege(r.oid, c.oid, 'INSERT') as can_insert,
       pg_catalog.has_table_privilege(r.oid, c.oid, 'UPDATE') as can_update,
       pg_catalog.has_table_privilege(r.oid, c.oid, 'DELETE') as can_delete,
       pg_catalog.has_table_privilege(r.oid, c.oid, 'TRUNCATE') as can_truncate
from pg_catalog.pg_class as c
join pg_catalog.pg_namespace as n on n.oid = c.relnamespace
cross join pg_catalog.pg_roles as r
where n.nspname = 'public' and c.relname in ('users', 'votes')
  and r.rolname in ('anon', 'authenticated', 'service_role', 'authenticator')
order by c.relname, r.rolname;

select c.relname as table_name, a.attname as column_name, r.rolname as role_name,
       pg_catalog.has_column_privilege(r.oid, c.oid, a.attnum, 'SELECT') as can_select,
       pg_catalog.has_column_privilege(r.oid, c.oid, a.attnum, 'INSERT') as can_insert,
       pg_catalog.has_column_privilege(r.oid, c.oid, a.attnum, 'UPDATE') as can_update,
       pg_catalog.has_column_privilege(r.oid, c.oid, a.attnum, 'REFERENCES') as can_reference
from pg_catalog.pg_class as c
join pg_catalog.pg_namespace as n on n.oid = c.relnamespace
join pg_catalog.pg_attribute as a on a.attrelid = c.oid
cross join pg_catalog.pg_roles as r
where n.nspname = 'public' and c.relname in ('users', 'votes')
  and a.attnum > 0 and not a.attisdropped
  and r.rolname in ('anon', 'authenticated', 'service_role', 'authenticator')
order by c.relname, a.attnum, r.rolname;

-- Membership can explain effective grants absent from either table's ACL.
select r.rolname as role_name, parent.rolname as member_of,
       pg_catalog.pg_has_role(r.oid, parent.oid, 'USAGE') as privileges_inherited
from pg_catalog.pg_roles as r
cross join pg_catalog.pg_roles as parent
where r.rolname in ('anon', 'authenticated', 'service_role', 'authenticator')
  and r.oid <> parent.oid
  and pg_catalog.pg_has_role(r.oid, parent.oid, 'MEMBER')
order by r.rolname, parent.rolname;

select tablename, policyname, permissive, roles, cmd, qual, with_check
from pg_catalog.pg_policies
where schemaname = 'public' and tablename in ('users', 'votes')
order by tablename, policyname;

-- Verify the existing keys used by the login lookup and vote upsert.
select tablename, indexname, indexdef
from pg_catalog.pg_indexes
where schemaname = 'public' and tablename in ('users', 'votes')
order by tablename, indexname;

-- Report only whether an in-database password hashing routine already exists.
select n.nspname as function_schema, p.proname as function_name,
       pg_catalog.pg_get_function_identity_arguments(p.oid) as arguments
from pg_catalog.pg_proc as p
join pg_catalog.pg_namespace as n on n.oid = p.pronamespace
where p.proname in ('argon2id', 'crypto_pwhash_str', 'crypto_pwhash_str_verify')
order by n.nspname, p.proname, arguments;

-- Check database logging defaults before a future credential migration.
-- Also verify overrides on the actual migration connection and external logs.
select name, setting
from pg_catalog.pg_settings
where name in ('log_statement', 'log_min_error_statement',
               'log_parameter_max_length', 'log_parameter_max_length_on_error',
               'pgaudit.log_parameter')
order by name;

commit;
