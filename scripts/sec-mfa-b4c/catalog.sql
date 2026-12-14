-- Lecture seule, sur cible isolée identifiée uniquement. Aucun contenu de ligne Auth.
BEGIN READ ONLY;
SELECT current_database(), current_user, current_setting('server_version');
SELECT n.nspname, c.relname, pg_get_userbyid(c.relowner) AS owner,
  c.relrowsecurity, c.relforcerowsecurity, c.relacl
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE (n.nspname = 'public' AND (c.relname LIKE 'admin_mfa_%' OR c.relname = 'profiles'))
   OR (n.nspname = 'auth' AND c.relname IN ('sessions', 'refresh_tokens'));
SELECT p.oid::regprocedure AS signature, pg_get_userbyid(p.proowner) AS owner,
  p.prosecdef, p.proconfig, p.proacl
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public' AND p.proname LIKE 'admin_mfa_%';
SELECT rolname, rolsuper, rolbypassrls, rolinherit FROM pg_roles;
SELECT roleid::regrole, member::regrole, admin_option FROM pg_auth_members;
SELECT schemaname, tablename, policyname, roles, cmd, qual, with_check
FROM pg_policies WHERE tablename LIKE 'admin_mfa_%' OR (schemaname = 'public' AND tablename = 'profiles');
SELECT conrelid::regclass, confrelid::regclass, conname, pg_get_constraintdef(oid)
FROM pg_constraint WHERE conrelid IN ('auth.sessions'::regclass, 'auth.refresh_tokens'::regclass);
SELECT tgrelid::regclass, tgname, tgenabled, pg_get_triggerdef(oid)
FROM pg_trigger WHERE NOT tgisinternal AND tgrelid IN ('public.profiles'::regclass, 'auth.sessions'::regclass);
SELECT defaclrole::regrole, defaclnamespace::regnamespace, defaclobjtype, defaclacl FROM pg_default_acl;
ROLLBACK;
