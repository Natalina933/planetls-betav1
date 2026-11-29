-- P2-08F: authenticated users may read only their own profile.
-- No write grant, role override, test-account exception or RLS bypass.
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '15s';
DO $$
DECLARE
  existing pg_policy%ROWTYPE;
BEGIN
  IF NOT EXISTS (SELECT FROM pg_class WHERE oid='public.profiles'::regclass AND relrowsecurity)
     OR NOT has_table_privilege('authenticated', 'public.profiles', 'SELECT') THEN
    RAISE EXCEPTION 'profiles must already have RLS and authenticated SELECT enabled';
  END IF;
  SELECT * INTO existing FROM pg_policy
    WHERE polrelid='public.profiles'::regclass AND polname='p208f_profiles_select_own';
  IF FOUND THEN
    IF existing.polcmd <> 'r' OR NOT existing.polpermissive
       OR existing.polroles <> ARRAY['authenticated'::regrole::oid]
       OR existing.polwithcheck IS NOT NULL
       OR pg_get_expr(existing.polqual, existing.polrelid) <> '(id = auth.uid())' THEN
      RAISE EXCEPTION 'Existing p208f_profiles_select_own policy differs; manual review required';
    END IF;
  ELSE
    CREATE POLICY p208f_profiles_select_own ON public.profiles
      FOR SELECT TO authenticated USING (id = auth.uid());
  END IF;
END;
$$;
COMMIT;
