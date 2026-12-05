-- Complément privé à cloud-schema-01-readonly.sql ; exécution socket local uniquement.
-- Inventaire, pas verdict de fidélité. Comparer à une référence approuvée hors dépôt.
BEGIN READ ONLY;
SELECT rolname, rolsuper, rolinherit, rolcreaterole, rolcreatedb, rolcanlogin,
       rolreplication, rolbypassrls, rolconnlimit, rolvaliduntil, rolconfig
FROM pg_roles ORDER BY rolname;
SELECT pg_get_userbyid(roleid) AS role, pg_get_userbyid(member) AS member,
       pg_get_userbyid(grantor) AS grantor, admin_option, inherit_option, set_option
FROM pg_auth_members ORDER BY 1,2,3;
SELECT nspname, pg_get_userbyid(nspowner) AS owner, nspacl
FROM pg_namespace ORDER BY nspname;
SELECT n.nspname, c.relname, c.relkind, pg_get_userbyid(c.relowner) AS owner,
       c.relacl, c.relrowsecurity, c.relforcerowsecurity
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname NOT LIKE 'pg_%' AND n.nspname <> 'information_schema' ORDER BY 1,2;
SELECT * FROM pg_policies ORDER BY schemaname,tablename,policyname;
SELECT n.nspname, c.relname, k.conname, k.convalidated, pg_get_constraintdef(k.oid)
FROM pg_constraint k JOIN pg_class c ON c.oid=k.conrelid
JOIN pg_namespace n ON n.oid=c.relnamespace ORDER BY 1,2,3;
SELECT n.nspname,c.relname,i.indisvalid,i.indisready,pg_get_indexdef(i.indexrelid)
FROM pg_index i JOIN pg_class c ON c.oid=i.indrelid
JOIN pg_namespace n ON n.oid=c.relnamespace ORDER BY 1,2,5;
SELECT n.nspname,c.relname,t.tgname,t.tgenabled,pg_get_triggerdef(t.oid)
FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid
JOIN pg_namespace n ON n.oid=c.relnamespace ORDER BY 1,2,3;
SELECT n.nspname,p.proname,pg_get_function_identity_arguments(p.oid),
       pg_get_userbyid(p.proowner),p.prosecdef,p.proconfig,p.proacl,pg_get_functiondef(p.oid)
FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
WHERE p.prokind IN ('f','p') AND n.nspname NOT LIKE 'pg_%' AND n.nspname <> 'information_schema'
ORDER BY 1,2,3;
SELECT * FROM pg_sequences ORDER BY schemaname,sequencename;
-- Inclut is_called ; aucune invocation nextval ne doit modifier la copie.
SELECT format('SELECT %L AS sequence, last_value, is_called FROM %I.%I;',
              schemaname||'.'||sequencename,schemaname,sequencename)
FROM pg_sequences ORDER BY schemaname,sequencename
\gexec
SELECT format('SELECT %L AS relation, count(*) AS rows FROM %I.%I;',
              schemaname||'.'||tablename,schemaname,tablename)
FROM pg_tables WHERE schemaname NOT LIKE 'pg_%' AND schemaname <> 'information_schema'
ORDER BY schemaname,tablename
\gexec
SELECT extname, extversion, pg_get_userbyid(extowner) AS owner FROM pg_extension ORDER BY extname;
COMMIT;
-- Ajouter dans post-restore.sql privé les assertions de comparaison, empreintes par PK,
-- ledger exact et la matrice RLS autorisé/refus inter-tenants/serveur (transactions annulées).
-- Une sortie sans erreur de cet inventaire ne vaut jamais PASS de ces assertions.
