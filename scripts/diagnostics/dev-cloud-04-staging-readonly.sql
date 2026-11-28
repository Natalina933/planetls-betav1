-- DEV-CLOUD-04 : diagnostic MANUEL, exclusivement dans planetls-staging.
-- Projet attendu : rhvyvpuqnsgrgacbwwqf.
-- INTERDIT : planetls-beta-v2 / dyqlixssykeecvtqmcxh.
-- Vérifier le projet affiché dans SQL Editor AVANT de sélectionner ce script.
-- Le nom de base "postgres" ne prouve pas la référence du projet Supabase.
-- Aucun secret, mot de passe Auth, JWT, fichier Storage ou contenu métier lu.
-- Script préparé et NON exécuté par Codex ; résultats à conserver en privé.
-- Utiliser le script complet. Toute erreur : ROLLBACK, ne pas ajouter de droits.

BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL statement_timeout = '30s';
SET LOCAL lock_timeout = '3s';

-- 01. Contexte : la référence peut être non renseignée dans SQL Editor.
SELECT current_database() AS database_name, current_user AS sql_role,
       current_setting('transaction_read_only') AS read_only,
       current_setting('server_version') AS postgres_version,
       current_setting('supabase.project_ref', true) AS optional_project_ref;

-- 02. Historique : existence puis lecture conditionnelle, sans erreur si absent.
SELECT to_regclass('supabase_migrations.schema_migrations') AS migration_ledger;
SELECT CASE WHEN to_regclass('supabase_migrations.schema_migrations') IS NOT NULL
  THEN query_to_xml(
    'SELECT to_jsonb(m)->>''version'' AS version, to_jsonb(m)->>''name'' AS name
       FROM supabase_migrations.schema_migrations m ORDER BY version',
    true, false, '')
  ELSE NULL::xml END AS migration_history_xml;
-- Ne pas lire la colonne statements : elle peut contenir des données historiques.

-- 03. Tables/vues, propriétaires et activation RLS réelles.
SELECT n.nspname AS schema_name, c.relname, c.relkind,
       pg_get_userbyid(c.relowner) AS owner,
       c.relrowsecurity AS rls_enabled, c.relforcerowsecurity AS rls_forced
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname IN ('public','auth','storage','supabase_migrations')
  AND c.relkind IN ('r','p','v','m')
ORDER BY n.nspname, c.relname;

-- 04. Colonnes et types ; pas de valeurs métier ni de valeurs par défaut sensibles.
SELECT table_schema, table_name, ordinal_position, column_name,
       data_type, udt_schema, udt_name, is_nullable, is_identity
FROM information_schema.columns
WHERE table_schema = 'public'
ORDER BY table_name, ordinal_position;

-- 05. Contraintes PK/FK/CHECK/UNIQUE et index : dépendances de migrations.
SELECT n.nspname AS schema_name, c.relname, k.conname, k.contype,
       k.convalidated, k.condeferrable, k.condeferred,
       pg_get_constraintdef(k.oid, true) AS definition
FROM pg_constraint k JOIN pg_class c ON c.oid = k.conrelid
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname IN ('public','storage') ORDER BY n.nspname,c.relname,k.conname;
SELECT schemaname, tablename, indexname, indexdef
FROM pg_indexes WHERE schemaname IN ('public','storage')
ORDER BY schemaname,tablename,indexname;

-- 06. Politiques et privilèges : ne pas déduire leur existence d'un HTTP 200 vide.
SELECT schemaname,tablename,policyname,permissive,roles,cmd,qual,with_check
FROM pg_policies WHERE schemaname IN ('public','storage','auth')
ORDER BY schemaname,tablename,policyname;
SELECT n.nspname AS schema_name,c.relname,
       CASE WHEN a.grantee=0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END AS grantee,
       a.privilege_type,a.is_grantable
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
CROSS JOIN LATERAL aclexplode(coalesce(c.relacl,acldefault('r',c.relowner))) a
WHERE n.nspname IN ('public','storage') AND c.relkind IN ('r','p','v','m')
ORDER BY n.nspname,c.relname,grantee,a.privilege_type;
SELECT rolname,rolsuper,rolcreaterole,rolbypassrls,rolinherit,rolcanlogin
FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role',current_user)
ORDER BY rolname;
SELECT r.rolname,
       has_schema_privilege(r.oid,'public','USAGE') AS public_usage,
       has_schema_privilege(r.oid,'public','CREATE') AS public_create
FROM pg_roles r WHERE r.rolname IN ('anon','authenticated','service_role');

-- 07. Triggers non internes, y compris Auth : aucune fonction déclenchée.
SELECT n.nspname AS schema_name,c.relname,t.tgname,t.tgenabled,
       p.proname AS function_name,pg_get_triggerdef(t.oid,true) AS definition
FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid
JOIN pg_namespace n ON n.oid=c.relnamespace JOIN pg_proc p ON p.oid=t.tgfoid
WHERE NOT t.tgisinternal AND n.nspname IN ('public','auth','storage')
ORDER BY n.nspname,c.relname,t.tgname;

-- 08. RPC/fonctions : signatures, propriétaires, SECURITY DEFINER et ACL.
-- Les empreintes servent à comparer des définitions privées, pas à authentifier un artefact.
SELECT n.nspname AS schema_name,p.proname,
       pg_get_function_identity_arguments(p.oid) AS identity_arguments,
       pg_get_function_result(p.oid) AS result_type,
       pg_get_userbyid(p.proowner) AS owner,p.prosecdef AS security_definer,
       p.provolatile,
       ARRAY(SELECT setting FROM unnest(p.proconfig) AS setting
             WHERE setting LIKE 'search_path=%' OR setting LIKE 'TimeZone=%'
                OR setting LIKE 'timezone=%') AS safe_function_config,
       md5(pg_get_functiondef(p.oid)) AS definition_md5,
       has_function_privilege('anon',p.oid,'EXECUTE') AS anon_execute,
       has_function_privilege('authenticated',p.oid,'EXECUTE') AS authenticated_execute,
       has_function_privilege('service_role',p.oid,'EXECUTE') AS service_execute
FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
WHERE n.nspname='public' AND p.prokind IN ('f','p')
ORDER BY p.proname,identity_arguments;

-- 09. Dépendances de vues/objets vers le schéma public.
SELECT pg_describe_object(d.classid,d.objid,d.objsubid) AS dependent_object,
       pg_describe_object(d.refclassid,d.refobjid,d.refobjsubid) AS referenced_object,
       d.deptype
FROM pg_depend d JOIN pg_class c ON d.refclassid='pg_class'::regclass AND c.oid=d.refobjid
JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname='public' AND d.deptype IN ('n','a')
ORDER BY referenced_object,dependent_object;

-- 10. Storage : configurations de buckets et quantités, jamais les noms d'objets.
SELECT CASE WHEN to_regclass('storage.buckets') IS NOT NULL THEN query_to_xml(
  'SELECT id,public,file_size_limit,allowed_mime_types FROM storage.buckets ORDER BY id',
  true,false,'') ELSE NULL::xml END AS buckets_xml;
SELECT CASE WHEN to_regclass('storage.objects') IS NOT NULL THEN query_to_xml(
  'SELECT bucket_id,count(*) AS object_count FROM storage.objects GROUP BY bucket_id ORDER BY bucket_id',
  true,false,'') ELSE NULL::xml END AS storage_counts_xml;

-- 11. Cohérence minimale des identités : compteurs seulement, pas d'identifiants.
SELECT CASE WHEN to_regclass('public.profiles') IS NOT NULL AND to_regclass('auth.users') IS NOT NULL
  THEN query_to_xml(
    'SELECT count(*) AS profiles_without_auth
       FROM public.profiles p LEFT JOIN auth.users u ON u.id=p.id WHERE u.id IS NULL',
    true,false,'') ELSE NULL::xml END AS identity_integrity_xml;

-- Aucun changement persistant, y compris si SQL Editor propose un bouton Commit.
ROLLBACK;
