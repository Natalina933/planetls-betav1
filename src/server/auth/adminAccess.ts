import "server-only";

import { NextRequest, NextResponse } from "next/server";
import { getToken } from "next-auth/jwt";
import { auth } from "./authOptions";
import { getAdminMfaPolicy } from "./adminMfaPolicy";
import { resolvePrincipalRights } from "./principalRights";

type AdminFailure = { ok: false; status: 401 | 403 | 503; mfaRequired?: true };
type AdminContext = {
  userId: string;
  sessionUserId: string;
  role: "admin" | "super_admin";
  isAdmin: true;
};

// Read the existing authentication cookies, never the active-profile selector.
const SESSION_COOKIE_NAMES = [
  "__Secure-authjs.session-token",
  "authjs.session-token",
  "__Secure-next-auth.session-token",
  "next-auth.session-token",
];

export async function readAdminAppToken(req: Pick<NextRequest, "headers">) {
  const secret = process.env.NEXTAUTH_SECRET ?? process.env.AUTH_SECRET;
  for (const cookieName of SESSION_COOKIE_NAMES) {
    const token = await getToken({ req, secret, cookieName, secureCookie: cookieName.startsWith("__Secure-") });
    if (token) return token;
  }
  return null;
}

export function readAdminMfaIdentity(token: Awaited<ReturnType<typeof readAdminAppToken>>, principalId: string) {
  const now = Math.floor(Date.now() / 1000);
  if (!token || token.id !== principalId || typeof token.planetlsSessionId !== "string" ||
      typeof token.planetlsSessionExpiresAt !== "number" || !Number.isSafeInteger(token.planetlsSessionExpiresAt) ||
      token.planetlsSessionExpiresAt <= now) return null;
  return { principalId, appSessionId: token.planetlsSessionId };
}

async function checkMfa(token: Awaited<ReturnType<typeof readAdminAppToken>>, principalId: string): Promise<
  { ok: true } | AdminFailure
> {
  const policy = getAdminMfaPolicy();
  if (policy === "off") return { ok: true };
  if (policy === "unavailable") return { ok: false, status: 503 };
  const { getAdminMfaRuntime } = await import("./adminMfaRuntime");
  const { authorizer } = getAdminMfaRuntime();
  const identity = readAdminMfaIdentity(token, principalId);
  if (!identity) {
    return { ok: false, status: 403, mfaRequired: true };
  }
  const result = await authorizer.check(identity);
  if (result.ok && !readAdminMfaIdentity(token, principalId)) {
    return { ok: false, status: 403, mfaRequired: true };
  }
  return !result.ok && result.status === 403 ? { ...result, mfaRequired: true } : result;
}

async function checkAdminPrincipal(principalProfileId: string | undefined): Promise<
  { ok: true; auth: AdminContext } | AdminFailure
> {
  const rights = await resolvePrincipalRights(principalProfileId ? { principalProfileId } : null);
  if (!rights.ok) {
    return { ok: false, status: rights.kind === "identity" ? 401 : rights.kind === "forbidden" ? 403 : 503 };
  }
  const { role } = rights.context;
  if (role !== "admin" && role !== "super_admin") return { ok: false, status: 403 };
  return {
    ok: true,
    auth: { userId: rights.context.principalProfileId, sessionUserId: rights.context.principalProfileId, role, isAdmin: true },
  };
}

/** auth() supplies the application ID written by PlanetLS's session callback. */
export async function resolveAdminSessionAccess() {
  try {
    const session = await auth();
    const checked = await checkAdminPrincipal(session?.user?.id);
    if (!checked.ok) return checked;
    if (!session?.user) return { ok: false, status: 401 } as const;
    const policy = getAdminMfaPolicy();
    if (policy === "unavailable") return { ok: false, status: 503 } as const;
    if (policy === "local-pilot") {
      const { headers } = await import("next/headers");
      const token = await readAdminAppToken({ headers: await headers() });
      const mfa = await checkMfa(token, checked.auth.userId);
      if (!mfa.ok) return mfa;
    }
    return {
      ...checked,
      session: {
        ...session,
        user: { ...session.user, id: checked.auth.userId, role: checked.auth.role, status: "active" },
      },
    };
  } catch {
    return { ok: false, status: 503 } as const;
  }
}

function denied(status: AdminFailure["status"], mfaRequired?: true) {
  const error = status === 401 ? "Non authentifié" : status === 403 ? "Accès refusé" : "Vérification des droits indisponible.";
  return { ok: false as const, status, response: NextResponse.json(
    mfaRequired ? { error: "Vérification multifacteur requise.", code: "MFA_REQUIRED" } : { error },
    { status, headers: { "Cache-Control": "no-store" } },
  ) };
}

/** No JWT role, sub, request parameter, or selected profile grants admin rights. */
export async function requireAdminApiAccess(req: NextRequest) {
  try {
    const token = await readAdminAppToken(req);
    if (token) {
      // token.id is set by applyCustomUserToToken after PlanetLS authentication.
      const checked = await checkAdminPrincipal(typeof token.id === "string" ? token.id : undefined);
      if (!checked.ok) return denied(checked.status);
      const mfa = await checkMfa(token, checked.auth.userId);
      return mfa.ok ? { ok: true as const, auth: checked.auth } : denied(mfa.status, mfa.mfaRequired);
    }
    const checked = await resolveAdminSessionAccess();
    return checked.ok ? { ok: true as const, auth: checked.auth } : denied(checked.status, "mfaRequired" in checked ? checked.mfaRequired : undefined);
  } catch {
    // Never return or log raw authentication/transport errors.
    return denied(503);
  }
}
