-- Proposition SEC-MFA-01B, hors du registre des migrations.
-- À qualifier en base isolée avant intégration au registre des migrations.
BEGIN;

CREATE TABLE public.admin_mfa_grants (
  app_session_id uuid PRIMARY KEY,
  supabase_session_id uuid NOT NULL UNIQUE,
  principal_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz
);

ALTER TABLE public.admin_mfa_grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_mfa_grants FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.admin_mfa_grants FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.admin_mfa_grants TO service_role;

CREATE TABLE public.admin_mfa_closed_sessions (
  app_session_id uuid PRIMARY KEY,
  principal_id uuid NOT NULL,
  closed_at timestamptz NOT NULL DEFAULT statement_timestamp()
);
CREATE TABLE public.admin_mfa_attempts (
  principal_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  window_start timestamptz NOT NULL,
  attempts integer NOT NULL CHECK (attempts BETWEEN 1 AND 5)
);
CREATE TABLE public.admin_mfa_enrollment_permissions (
  principal_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  enrollment_reserved_at timestamptz
);
ALTER TABLE public.admin_mfa_closed_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_mfa_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_mfa_enrollment_permissions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.admin_mfa_closed_sessions, public.admin_mfa_attempts, public.admin_mfa_enrollment_permissions
  FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.admin_mfa_enrollment_permissions TO service_role;

CREATE FUNCTION public.admin_mfa_supabase_session_active(
  p_principal_id uuid,
  p_session_id uuid
) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT FROM auth.sessions AS s
    WHERE s.id = p_session_id
      AND s.user_id = p_principal_id
      AND (s.not_after IS NULL OR s.not_after > pg_catalog.statement_timestamp())
  )
$$;

REVOKE ALL ON FUNCTION public.admin_mfa_supabase_session_active(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_mfa_supabase_session_active(uuid, uuid)
  TO service_role;

CREATE FUNCTION public.admin_mfa_reserve_attempt(p_principal_id uuid, p_app_session_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE reserved integer;
BEGIN
  IF EXISTS (SELECT FROM public.admin_mfa_closed_sessions WHERE app_session_id = p_app_session_id) THEN
    RETURN false;
  END IF;
  INSERT INTO public.admin_mfa_attempts AS a (principal_id, window_start, attempts)
  VALUES (p_principal_id, statement_timestamp(), 1)
  ON CONFLICT (principal_id) DO UPDATE SET
    attempts = CASE WHEN a.window_start <= statement_timestamp() - interval '5 minutes' THEN 1 ELSE a.attempts + 1 END,
    window_start = CASE WHEN a.window_start <= statement_timestamp() - interval '5 minutes' THEN statement_timestamp() ELSE a.window_start END
  WHERE a.window_start <= statement_timestamp() - interval '5 minutes' OR a.attempts < 5
  RETURNING attempts INTO reserved;
  RETURN reserved IS NOT NULL;
END
$$;

CREATE FUNCTION public.admin_mfa_insert_grant(
  p_principal_id uuid, p_app_session_id uuid, p_supabase_session_id uuid, p_expires_at timestamptz
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(p_app_session_id::text, 601));
  PERFORM 1 FROM public.profiles
    WHERE id = p_principal_id AND status = 'active' AND role IN ('admin', 'super_admin') FOR SHARE;
  IF NOT FOUND THEN RETURN false; END IF;
  IF p_expires_at <= clock_timestamp() OR p_expires_at > clock_timestamp() + interval '15 minutes'
      OR EXISTS (SELECT FROM public.admin_mfa_closed_sessions WHERE app_session_id = p_app_session_id)
      OR NOT public.admin_mfa_supabase_session_active(p_principal_id, p_supabase_session_id) THEN
    RETURN false;
  END IF;
  INSERT INTO public.admin_mfa_grants (app_session_id, supabase_session_id, principal_id, expires_at)
  VALUES (p_app_session_id, p_supabase_session_id, p_principal_id, p_expires_at)
  ON CONFLICT DO NOTHING;
  RETURN FOUND;
END
$$;

CREATE FUNCTION public.admin_mfa_invalidate_on_profile_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.role IS DISTINCT FROM OLD.role OR NEW.status IS DISTINCT FROM OLD.status THEN
    UPDATE public.admin_mfa_grants SET revoked_at = clock_timestamp()
    WHERE principal_id = OLD.id AND revoked_at IS NULL;
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER admin_mfa_invalidate_on_profile_change
  AFTER UPDATE OF role, status ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.admin_mfa_invalidate_on_profile_change();

CREATE FUNCTION public.admin_mfa_reserve_enrollment(p_principal_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  UPDATE public.admin_mfa_enrollment_permissions
  SET enrollment_reserved_at = statement_timestamp()
  WHERE principal_id = p_principal_id AND expires_at > statement_timestamp()
    AND (enrollment_reserved_at IS NULL OR enrollment_reserved_at <= statement_timestamp() - interval '5 minutes');
  RETURN FOUND;
END
$$;

CREATE FUNCTION public.admin_mfa_is_app_session_open(p_app_session_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT p_app_session_id IS NOT NULL AND NOT EXISTS (
    SELECT FROM public.admin_mfa_closed_sessions WHERE app_session_id = p_app_session_id
  )
$$;

-- Call this RPC separately and confirm its commit before requesting cleanup.
CREATE FUNCTION public.admin_mfa_mark_session_closed(p_principal_id uuid, p_app_session_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF p_principal_id IS NULL OR p_app_session_id IS NULL THEN RETURN false; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_app_session_id::text, 601));
  IF EXISTS (SELECT FROM public.admin_mfa_closed_sessions
      WHERE app_session_id = p_app_session_id AND principal_id <> p_principal_id)
    OR EXISTS (SELECT FROM public.admin_mfa_grants
      WHERE app_session_id = p_app_session_id AND principal_id <> p_principal_id) THEN
    RETURN false;
  END IF;

  INSERT INTO public.admin_mfa_closed_sessions (app_session_id, principal_id)
  VALUES (p_app_session_id, p_principal_id) ON CONFLICT DO NOTHING;
  RETURN true;
END
$$;

CREATE FUNCTION public.admin_mfa_close_session(p_principal_id uuid, p_app_session_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE linked_session_id uuid;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(p_app_session_id::text, 601));
  IF NOT EXISTS (SELECT FROM public.admin_mfa_closed_sessions
      WHERE app_session_id = p_app_session_id AND principal_id = p_principal_id) THEN
    RETURN false;
  END IF;

  UPDATE public.admin_mfa_grants SET revoked_at = COALESCE(revoked_at, clock_timestamp())
  WHERE app_session_id = p_app_session_id AND principal_id = p_principal_id
  RETURNING supabase_session_id INTO linked_session_id;

  -- Same transaction and same principal. Qualification must verify refresh-token cleanup
  -- and remaining JWT lifetime against the actual Supabase Auth schema.
  DELETE FROM auth.sessions WHERE id = linked_session_id AND user_id = p_principal_id;
  RETURN true;
END
$$;

REVOKE ALL ON FUNCTION public.admin_mfa_reserve_attempt(uuid, uuid),
  public.admin_mfa_insert_grant(uuid, uuid, uuid, timestamptz),
  public.admin_mfa_is_app_session_open(uuid), public.admin_mfa_mark_session_closed(uuid, uuid),
  public.admin_mfa_close_session(uuid, uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_mfa_reserve_attempt(uuid, uuid),
  public.admin_mfa_insert_grant(uuid, uuid, uuid, timestamptz),
  public.admin_mfa_is_app_session_open(uuid), public.admin_mfa_mark_session_closed(uuid, uuid),
  public.admin_mfa_close_session(uuid, uuid) TO service_role;
REVOKE ALL ON FUNCTION public.admin_mfa_invalidate_on_profile_change(),
  public.admin_mfa_reserve_enrollment(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_mfa_reserve_enrollment(uuid) TO service_role;

-- Entretien DBA à qualifier. Aucune tâche n'est installée par la proposition.
-- Conserver les marqueurs au-delà de la borne absolue de huit heures de la
-- session applicative, avec une marge pour le décalage d'horloge et les requêtes en cours.
-- Proposition de neuf heures à qualifier avant d'activer une purge :
-- DELETE FROM public.admin_mfa_closed_sessions WHERE closed_at < now() - interval '9 hours';
-- DELETE FROM public.admin_mfa_grants WHERE created_at < now() - interval '9 hours';
-- DELETE FROM public.admin_mfa_attempts WHERE window_start < now() - interval '1 day';
-- DELETE FROM public.admin_mfa_enrollment_permissions WHERE expires_at < now() - interval '1 day';

COMMIT;
