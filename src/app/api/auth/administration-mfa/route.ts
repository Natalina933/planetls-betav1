import { NextRequest, NextResponse } from "next/server";
import { readAdminAppToken, readAdminMfaIdentity } from "@/server/auth/adminAccess";
import { getAdminMfaRuntime } from "@/server/auth/adminMfaRuntime";
import { resolvePrincipalRights } from "@/server/auth/principalRights";

const ID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

function reply(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: NextRequest) {
  if (!process.env.PLANETLS_ADMIN_MFA) return reply({ error: "Introuvable." }, 404);
  try {
    const origin = process.env.AUTH_URL;
    const port = /^http:\/\/127\.0\.0\.1:(\d+)$/.exec(origin ?? "")?.[1];
    const host = `127.0.0.1:${port}`;
    const forwardedFor = req.headers.get("x-forwarded-for");
    if (!port || req.headers.get("host") !== host ||
        (req.nextUrl.origin !== origin && req.nextUrl.origin !== `http://localhost:${port}`) ||
        req.headers.has("forwarded") || req.headers.has("x-real-ip") ||
        (req.headers.get("x-forwarded-host") ?? host) !== host ||
        (req.headers.get("x-forwarded-proto") ?? "http") !== "http" ||
        (req.headers.get("x-forwarded-port") ?? port) !== port ||
        (forwardedFor !== null && !["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(forwardedFor)) ||
        req.headers.get("origin") !== origin || req.headers.get("sec-fetch-site") === "cross-site" ||
        req.headers.has("authorization") || !req.headers.get("content-type")?.startsWith("application/json")) {
      return reply({ error: "Requête refusée." }, 403);
    }

    const runtime = getAdminMfaRuntime();
    const token = await readAdminAppToken(req);
    const identity = typeof token?.id === "string" ? readAdminMfaIdentity(token, token.id) : null;
    if (!identity || !ID.test(identity.principalId) || !ID.test(identity.appSessionId)) {
      return reply({ error: "Reconnectez-vous pour commencer une nouvelle vérification." }, 401);
    }
    const { principalId } = identity;
    const rights = await resolvePrincipalRights({ principalProfileId: principalId });
    if (!rights.ok || (rights.context.role !== "admin" && rights.context.role !== "super_admin")) {
      const status = !rights.ok && rights.kind === "unavailable" ? 503 : 403;
      return reply({ error: status === 503 ? "Vérification indisponible." : "Accès refusé." }, status);
    }
    const existing = await runtime.authorizer.check(identity);
    if (existing.ok) return reply({ verified: true });
    if (existing.status === 503) return reply({ error: "Vérification indisponible." }, 503);

    const body = await req.json().catch(() => null);
    const action = body?.action;
    if (typeof body?.password !== "string" || !body.password || body.password.length > 1024 ||
        (action !== "list" && action !== "enroll" && action !== "verify") ||
        (action === "verify" && (typeof body.factorId !== "string" || !ID.test(body.factorId) ||
          typeof body.code !== "string" || !/^\d{6}$/.test(body.code)))) {
      return reply({ error: "Saisissez votre mot de passe et, si demandé, un code à six chiffres." }, 400);
    }
    if (!(await runtime.reserveAttempt(identity))) {
      return reply({ error: "Trop de tentatives. Patientez jusqu’à cinq minutes avant de réessayer." }, 429);
    }

    if (typeof token?.email !== "string" || !token.email) {
      return reply({ error: "Reconnectez-vous avec vos identifiants PlanetLS." }, 401);
    }
    const client = runtime.newAuthClient();
    const { data: login, error: loginError } = await client.auth.signInWithPassword({
      email: token.email, password: body.password,
    });
    let keepSession = false;
    try {
      if (loginError || !login.session || login.user?.id !== principalId) {
        return reply({ error: "Vérification de l’identité impossible." }, loginError?.status === 400 ? 403 : 503);
      }
      const claims = await runtime.verifyClaims(login.session.access_token);
      if (claims?.sub !== principalId || typeof claims.session_id !== "string") {
        return reply({ error: "Vérification de l’identité impossible." }, 403);
      }
      const { data: enrolled, error: factorError } = await client.auth.mfa.listFactors();
      if (factorError || !enrolled) return reply({ error: "Liste des facteurs indisponible." }, 503);
      const totp = enrolled.all.filter((factor) => factor.factor_type === "totp");
      const verified = totp.filter((factor) => factor.status === "verified");
      const canEnroll = verified.length === 0 && await runtime.canEnroll(principalId);
      if (action === "list") {
        const factors = canEnroll ? totp : verified;
        return reply({ canEnroll, factors: factors.map((factor, index) => ({
          id: factor.id, label: factor.friendly_name || `Application d’authentification ${index + 1}`,
        })) });
      }
      if (action === "enroll") {
        if (!canEnroll || totp.length > 0) return reply({ error: "Enrôlement initial indisponible." }, 403);
        if (!(await runtime.reserveEnrollment(principalId))) {
          return reply({ error: "Un enrôlement a déjà été demandé. Patientez avant de réessayer." }, 429);
        }
        const { data, error } = await client.auth.mfa.enroll({ factorType: "totp", friendlyName: "PlanetLS Administration" });
        const svgPrefix = "data:image/svg+xml;utf-8,";
        if (error || !data?.totp.secret || !data.totp.qr_code.startsWith(svgPrefix)) {
          return reply({ error: "Enrôlement indisponible." }, 503);
        }
        // The provider-generated SVG is rendered as an image, never as inline HTML.
        const qr = Buffer.from(data.totp.qr_code.slice(svgPrefix.length)).toString("base64");
        return reply({ qr, setupKey: data.totp.secret, factorId: data.id });
      }
      const factor = totp.find((entry) => entry.id === body.factorId);
      if (!factor || (factor.status !== "verified" && !canEnroll)) {
        return reply({ error: "Facteur indisponible." }, 403);
      }
      const challengeStartedAt = runtime.now();
      const { data, error } = await client.auth.mfa.challengeAndVerify({ factorId: factor.id, code: body.code });
      if (error || !data?.access_token) {
        const status = error?.status === 429 ? 429 : error?.status && error.status < 500 ? 403 : 503;
        return reply({ error: status === 429 ? "Trop de tentatives." : status === 403 ?
          "Code incorrect ou expiré. Réessayez avec le code affiché." : "Vérification indisponible." }, status);
      }
      const result = await runtime.authorizer.issue(identity, {
        accessToken: data.access_token, supabaseSessionId: claims.session_id, challengeStartedAt,
      });
      if (!result.ok) return reply({ error: "Autorisation indisponible. Reconnectez-vous pour recommencer." }, result.status);
      keepSession = true;
      return reply({ verified: true });
    } finally {
      if (!keepSession && login.session) {
        const { error } = await client.auth.signOut({ scope: "local" });
        if (error) throw new Error("Fermeture de la session Supabase indisponible.");
      }
    }
  } catch {
    return reply({ error: "Vérification multifacteur indisponible." }, 503);
  }
}
