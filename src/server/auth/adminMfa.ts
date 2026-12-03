import "server-only";

import { createClient } from "@supabase/supabase-js";

const SESSION_ID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const MAX_GRANT_SECONDS = 15 * 60;

export type AdminMfaIdentity = Readonly<{
  principalId: string;
  appSessionId: string;
}>;

export type AdminMfaGrant = AdminMfaIdentity & Readonly<{
  supabaseSessionId: string;
  expiresAt: number;
  revoked: boolean;
}>;

type Claims = Readonly<Record<string, unknown>>;
type Decision = { ok: true } | { ok: false; status: 401 | 403 | 503 };

type Dependencies = {
  issuer: string;
  now: () => number;
  verifyClaims: (accessToken: string) => Promise<Claims | null>;
  hasCurrentAdminRights: (principalId: string) => Promise<boolean>;
  isSupabaseSessionActive: (principalId: string, sessionId: string) => Promise<boolean>;
  // Insert atomically. Either session ID already present means the proof
  // was consumed, including when the existing grant has been revoked.
  insertGrant: (grant: AdminMfaGrant) => Promise<boolean>;
  readGrant: (appSessionId: string) => Promise<AdminMfaGrant | null>;
  isAppSessionOpen: (appSessionId: string) => Promise<boolean>;
  markSessionClosed: (identity: AdminMfaIdentity) => Promise<void>;
  revokeGrant: (identity: AdminMfaIdentity) => Promise<void>;
};

function isIdentity(identity: AdminMfaIdentity | null): identity is AdminMfaIdentity {
  return Boolean(identity && SESSION_ID.test(identity.principalId) && SESSION_ID.test(identity.appSessionId));
}

function hasCurrentTotp(methods: unknown, startedAt: number, now: number) {
  return Array.isArray(methods) && methods.some((entry) => {
    if (!entry || typeof entry !== "object") return false;
    const { method, timestamp } = entry as Record<string, unknown>;
    return (method === "totp" || method === "mfa/totp") &&
      typeof timestamp === "number" && Number.isSafeInteger(timestamp) &&
      timestamp >= startedAt && timestamp <= now;
  });
}

/** Call from the server with the token returned by Supabase MFA verification. */
export function createAdminMfaAuthorizer(deps: Dependencies) {
  async function issue(
    identity: AdminMfaIdentity | null,
    proof: { accessToken: string; supabaseSessionId: string; challengeStartedAt: number },
  ): Promise<Decision> {
    if (!isIdentity(identity)) return { ok: false, status: 401 };
    try {
      const { accessToken, supabaseSessionId, challengeStartedAt } = proof;
      const now = deps.now();
      if (!SESSION_ID.test(supabaseSessionId) || !Number.isSafeInteger(challengeStartedAt) ||
          challengeStartedAt > now || now - challengeStartedAt >= 300) return { ok: false, status: 403 };
      const claims = await deps.verifyClaims(accessToken);
      if (!claims || claims.iss !== deps.issuer || claims.aud !== "authenticated" ||
          claims.role !== "authenticated" || claims.aal !== "aal2" || claims.sub !== identity.principalId ||
          claims.session_id !== supabaseSessionId || typeof claims.exp !== "number" ||
          !Number.isSafeInteger(claims.exp) || claims.exp <= now ||
          !hasCurrentTotp(claims.amr, challengeStartedAt, now)) return { ok: false, status: 403 };

      if (!(await deps.hasCurrentAdminRights(identity.principalId)) ||
          !(await deps.isSupabaseSessionActive(identity.principalId, supabaseSessionId))) {
        return { ok: false, status: 403 };
      }
      const stored = await deps.insertGrant({
        ...identity, supabaseSessionId, revoked: false,
        expiresAt: Math.min(claims.exp, now + MAX_GRANT_SECONDS),
      });
      return stored ? { ok: true } : { ok: false, status: 403 };
    } catch {
      return { ok: false, status: 503 };
    }
  }

  async function check(identity: AdminMfaIdentity | null): Promise<Decision> {
    if (!isIdentity(identity)) return { ok: false, status: 401 };
    try {
      const row = await deps.readGrant(identity.appSessionId);
      if (!row || row.revoked !== false || row.principalId !== identity.principalId ||
          row.appSessionId !== identity.appSessionId || !SESSION_ID.test(row.supabaseSessionId) ||
          !Number.isSafeInteger(row.expiresAt) || row.expiresAt <= deps.now() ||
          !(await deps.hasCurrentAdminRights(identity.principalId)) ||
          !(await deps.isSupabaseSessionActive(identity.principalId, row.supabaseSessionId)) ||
          !(await deps.isAppSessionOpen(identity.appSessionId))) {
        return { ok: false, status: 403 };
      }
      return row.expiresAt > deps.now() ? { ok: true } : { ok: false, status: 403 };
    } catch {
      return { ok: false, status: 503 };
    }
  }

  async function revoke(identity: AdminMfaIdentity | null): Promise<Decision> {
    if (!isIdentity(identity)) return { ok: false, status: 401 };
    try {
      await deps.markSessionClosed(identity);
      await deps.revokeGrant(identity);
      return { ok: true };
    } catch {
      return { ok: false, status: 503 };
    }
  }

  return { issue, check, revoke };
}

/** Supabase validates JWT signatures locally or through Auth for symmetric keys. */
export function createSupabaseMfaVerifier(url: string, anonKey: string, fetcher?: typeof fetch) {
  const client = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: fetcher },
  });
  return async (token: string): Promise<Claims | null> => {
    if (!token) return null;
    const { data, error } = await client.auth.getClaims(token);
    if (error) {
      if (error.status === 400 || error.status === 401 || error.status === 403 ||
          error.code === "invalid_jwt" || error.code === "bad_jwt") return null;
      throw new Error("Vérification Supabase indisponible.");
    }
    return data?.claims ?? null;
  };
}
