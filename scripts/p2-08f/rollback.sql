-- Apply only if the saved pre-migration catalogue confirms this policy absent.
-- Fail-closed rollback: own-profile login will stop again. No data removed.
BEGIN;
SET LOCAL lock_timeout = '3s';
DROP POLICY IF EXISTS p208f_profiles_select_own ON public.profiles;
COMMIT;
