-- P2-08F: catalogue profiles seulement, aucune ligne personnelle exportée.
SELECT jsonb_build_object(
  'rls', c.relrowsecurity,
  'force_rls', c.relforcerowsecurity,
  'owner', pg_get_userbyid(c.relowner),
  'acl', c.relacl,
  'columns', (SELECT jsonb_agg(jsonb_build_object(
    'name', a.attname, 'type', format_type(a.atttypid,a.atttypmod),
    'not_null', a.attnotnull, 'default', pg_get_expr(d.adbin,d.adrelid),
    'acl', a.attacl) ORDER BY a.attnum)
    FROM pg_attribute a LEFT JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum
    WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped),
  'policies', (SELECT coalesce(jsonb_agg(jsonb_build_object(
    'name', p.policyname, 'roles', p.roles, 'command', p.cmd,
    'permissive', p.permissive, 'using', p.qual, 'check', p.with_check)), '[]'::jsonb)
    FROM pg_policies p WHERE p.schemaname='public' AND p.tablename='profiles'),
  'triggers', (SELECT coalesce(jsonb_agg(jsonb_build_object(
    'name', t.tgname, 'definition', pg_get_triggerdef(t.oid))), '[]'::jsonb)
    FROM pg_trigger t WHERE t.tgrelid=c.oid AND NOT t.tgisinternal),
  'constraints', (SELECT coalesce(jsonb_agg(jsonb_build_object(
    'name', k.conname, 'type', k.contype, 'definition', pg_get_constraintdef(k.oid))), '[]'::jsonb)
    FROM pg_constraint k WHERE k.conrelid=c.oid),
  'profile_count', (SELECT count(*) FROM public.profiles),
  'authenticated_select', has_table_privilege('authenticated','public.profiles','SELECT'),
  'anon_select', has_table_privilege('anon','public.profiles','SELECT'),
  'auth_uid_definition', pg_get_functiondef('auth.uid()'::regprocedure)
) AS inspection
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname='public' AND c.relname='profiles';
