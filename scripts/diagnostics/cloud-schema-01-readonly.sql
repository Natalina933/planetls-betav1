-- Metadata only. Submit through the staging Management API /query/read-only.
-- No business rows, Auth secrets, mutations or migration-ledger repair.
SELECT jsonb_build_object(
  'captured_at', statement_timestamp(),
  'postgres_version', current_setting('server_version'),
  'ledger', (SELECT coalesce(jsonb_agg(to_jsonb(m) ORDER BY version), '[]'::jsonb)
             FROM supabase_migrations.schema_migrations m),
  'relations', (SELECT coalesce(jsonb_agg(jsonb_build_object(
    'schema', n.nspname, 'name', c.relname, 'kind', c.relkind,
    'owner', pg_get_userbyid(c.relowner), 'rls', c.relrowsecurity,
    'force_rls', c.relforcerowsecurity, 'acl', c.relacl) ORDER BY n.nspname,c.relname), '[]'::jsonb)
    FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname IN ('public','storage','auth') AND c.relkind IN ('r','p','v','m','S')),
  'columns', (SELECT coalesce(jsonb_agg(to_jsonb(c) ORDER BY table_name,ordinal_position), '[]'::jsonb)
    FROM information_schema.columns c WHERE table_schema='public'),
  'constraints', (SELECT coalesce(jsonb_agg(jsonb_build_object(
    'schema', n.nspname, 'table', c.relname, 'name', k.conname,
    'validated', k.convalidated, 'definition', pg_get_constraintdef(k.oid,true)) ORDER BY n.nspname,c.relname,k.conname), '[]'::jsonb)
    FROM pg_constraint k JOIN pg_class c ON c.oid=k.conrelid JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname IN ('public','storage')),
  'indexes', (SELECT coalesce(jsonb_agg(to_jsonb(i) ORDER BY schemaname,tablename,indexname), '[]'::jsonb)
    FROM pg_indexes i WHERE schemaname IN ('public','storage')),
  'policies', (SELECT coalesce(jsonb_agg(to_jsonb(p) ORDER BY schemaname,tablename,policyname), '[]'::jsonb)
    FROM pg_policies p WHERE schemaname IN ('public','storage')),
  'triggers', (SELECT coalesce(jsonb_agg(jsonb_build_object(
    'schema', n.nspname, 'table', c.relname, 'name', t.tgname,
    'enabled', t.tgenabled, 'definition', pg_get_triggerdef(t.oid,true)) ORDER BY n.nspname,c.relname,t.tgname), '[]'::jsonb)
    FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE NOT t.tgisinternal AND n.nspname IN ('public','storage','auth')),
  'functions', (SELECT coalesce(jsonb_agg(jsonb_build_object(
    'schema', n.nspname, 'name', p.proname, 'arguments', pg_get_function_identity_arguments(p.oid),
    'owner', pg_get_userbyid(p.proowner), 'security_definer', p.prosecdef, 'config', p.proconfig,
    'acl', p.proacl, 'definition', pg_get_functiondef(p.oid)) ORDER BY n.nspname,p.proname,p.oid), '[]'::jsonb)
    FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname='public' AND p.prokind IN ('f','p')),
  'role_membership', (SELECT coalesce(jsonb_agg(jsonb_build_object(
    'role', pg_get_userbyid(roleid), 'member', pg_get_userbyid(member), 'admin_option', admin_option)), '[]'::jsonb)
    FROM pg_auth_members),
  'roles', (SELECT coalesce(jsonb_agg(jsonb_build_object(
    'name', rolname, 'superuser', rolsuper, 'bypass_rls', rolbypassrls, 'inherit', rolinherit)), '[]'::jsonb)
    FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role','authenticator','postgres')),
  'default_acl', (SELECT coalesce(jsonb_agg(jsonb_build_object(
    'owner', pg_get_userbyid(d.defaclrole), 'schema', n.nspname, 'type', d.defaclobjtype, 'acl', d.defaclacl)), '[]'::jsonb)
    FROM pg_default_acl d LEFT JOIN pg_namespace n ON n.oid=d.defaclnamespace),
  'column_grants', (SELECT coalesce(jsonb_agg(to_jsonb(g)), '[]'::jsonb)
    FROM information_schema.column_privileges g WHERE table_schema='public'),
  'extensions', (SELECT coalesce(jsonb_agg(jsonb_build_object('name', extname, 'version', extversion)), '[]'::jsonb)
    FROM pg_extension),
  'storage_buckets', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', id, 'public', public)), '[]'::jsonb)
    FROM storage.buckets)
) AS inspection;
