import "server-only";

import { createClient } from "@supabase/supabase-js";
import { asLooseSupabaseClient } from "@/app/api/_shared/untypedSupabase";
import { createAdminMfaAuthorizer, createSupabaseMfaVerifier, type AdminMfaIdentity } from "./adminMfa";
import { resolvePrincipalRights } from "./principalRights";
import { getAdminMfaPolicy } from "./adminMfaPolicy";
import cloudTarget from "../../../config/dev-cloud-target.json";

export function getAdminMfaRuntime() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const policy = getAdminMfaPolicy();
  const local = policy === "local-pilot" && process.env.PLANETLS_DEV_MODE === "local" &&
    (url === "http://127.0.0.1:54321" || url === "http://localhost:54321");
  const staging = policy === "staging-pilot" && process.env.PLANETLS_DEV_MODE === "cloud" &&
    cloudTarget.status === "confirmed-development" &&
    /^[a-z0-9]+$/.test(cloudTarget.developmentProjectRef) &&
    cloudTarget.productionProjectRefs.length > 0 &&
    !cloudTarget.productionProjectRefs.includes(cloudTarget.developmentProjectRef) &&
    url === `https://${cloudTarget.developmentProjectRef}.supabase.co` &&
    /^http:\/\/127\.0\.0\.1:\d+$/.test(process.env.AUTH_URL ?? "") &&
    process.env.AUTH_URL === process.env.NEXTAUTH_URL;
  if ((!local && !staging) || process.env.NODE_ENV !== "development" ||
      process.env.VERCEL || process.env.PLANETLS_DEV_LAUNCHER !== "approved-loopback" ||
      !url || url !== process.env.PLANETLS_DEV_TARGET || url !== process.env.SUPABASE_URL || !anonKey || !serviceKey) {
    throw new Error("Configuration MFA indisponible.");
  }

  const targetFetch: typeof fetch = (input, init) => {
    const destination = input instanceof Request ? input.url : input;
    const target = new URL(destination);
    if (target.origin !== url || target.username || target.password) throw new Error("Destination MFA refusée.");
    const timeout = AbortSignal.timeout(8000);
    const upstreamSignal = init?.signal ?? (input instanceof Request ? input.signal : undefined);
    return fetch(input, { ...init, cache: "no-store", redirect: "error",
      signal: upstreamSignal ? AbortSignal.any([upstreamSignal, timeout]) : timeout });
  };
  const options = {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    global: { fetch: targetFetch },
  };
  const db = asLooseSupabaseClient(createClient(url, serviceKey, options));
  const verifyClaims = createSupabaseMfaVerifier(url, anonKey, targetFetch);
  const now = () => Math.floor(Date.now() / 1000);

  async function rpcFlag(name: string, args: Record<string, unknown>) {
    const { data, error } = await db.rpc(name, args);
    if (error || typeof data !== "boolean") throw new Error("Registre MFA indisponible.");
    return data;
  }

  const authorizer = createAdminMfaAuthorizer({
    issuer: `${url}/auth/v1`,
    now,
    verifyClaims,
    async hasCurrentAdminRights(principalId) {
      const rights = await resolvePrincipalRights({ principalProfileId: principalId });
      if (!rights.ok) {
        if (rights.kind === "unavailable") throw new Error("Droits administratifs indisponibles.");
        return false;
      }
      return rights.context.role === "admin" || rights.context.role === "super_admin";
    },
    isSupabaseSessionActive: (principalId, sessionId) => rpcFlag("admin_mfa_supabase_session_active", {
      p_principal_id: principalId, p_session_id: sessionId,
    }),
    insertGrant: (grant) => rpcFlag("admin_mfa_insert_grant", {
      p_principal_id: grant.principalId, p_app_session_id: grant.appSessionId,
      p_supabase_session_id: grant.supabaseSessionId, p_expires_at: new Date(grant.expiresAt * 1000).toISOString(),
    }),
    async readGrant(appSessionId) {
      const { data, error } = await db.from("admin_mfa_grants")
        .select("app_session_id,principal_id,supabase_session_id,expires_at,revoked_at")
        .eq("app_session_id", appSessionId).maybeSingle<{
          app_session_id: string; principal_id: string; supabase_session_id: string; expires_at: string; revoked_at: string | null;
        }>();
      if (error) throw new Error("Registre MFA indisponible.");
      return data ? {
        appSessionId: data.app_session_id, principalId: data.principal_id, supabaseSessionId: data.supabase_session_id,
        expiresAt: Math.floor(Date.parse(data.expires_at) / 1000), revoked: data.revoked_at !== null,
      } : null;
    },
    isAppSessionOpen: (appSessionId) => rpcFlag("admin_mfa_is_app_session_open", {
      p_app_session_id: appSessionId,
    }),
    async markSessionClosed(identity) {
      if (!(await rpcFlag("admin_mfa_mark_session_closed", {
        p_principal_id: identity.principalId, p_app_session_id: identity.appSessionId,
      }))) throw new Error("Fermeture de session MFA non confirmée.");
    },
    async revokeGrant(identity) {
      if (!(await rpcFlag("admin_mfa_close_session", {
        p_principal_id: identity.principalId, p_app_session_id: identity.appSessionId,
      }))) throw new Error("Révocation MFA indisponible.");
    },
  });

  return {
    authorizer, now, verifyClaims,
    newAuthClient: () => createClient(url, anonKey, options),
    reserveAttempt: (identity: AdminMfaIdentity) => rpcFlag("admin_mfa_reserve_attempt", {
      p_principal_id: identity.principalId, p_app_session_id: identity.appSessionId,
    }),
    reserveEnrollment: (principalId: string) => rpcFlag("admin_mfa_reserve_enrollment", { p_principal_id: principalId }),
    async canEnroll(principalId: string) {
      const { data, error } = await db.from("admin_mfa_enrollment_permissions").select("principal_id")
        .eq("principal_id", principalId).gt("expires_at", new Date().toISOString()).maybeSingle();
      if (error) throw new Error("Autorisation d’enrôlement indisponible.");
      return data !== null;
    },
  };
}
