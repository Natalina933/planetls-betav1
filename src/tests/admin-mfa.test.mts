import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import ts from "typescript";
import type * as AdminMfa from "../server/auth/adminMfa";
import type { AdminMfaGrant } from "../server/auth/adminMfa";

const file = new URL("../server/auth/adminMfa.ts", import.meta.url);
const compiled = ts.transpileModule(readFileSync(file, "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const nativeRequire = createRequire(import.meta.url);
const moduleExports = {} as typeof AdminMfa;
new Function("require", "exports", compiled)((name: string) => {
  return name === "server-only" ? {} : nativeRequire(name);
}, moduleExports);
const { createAdminMfaAuthorizer, createSupabaseMfaVerifier } = moduleExports;

const principalId = "11111111-1111-4111-8111-111111111111";
const appSessionId = "22222222-2222-4222-8222-222222222222";
const supabaseSessionId = "33333333-3333-4333-8333-333333333333";
const otherId = "44444444-4444-4444-8444-444444444444";
const identity = { principalId, appSessionId };
const issuer = "https://synthetic.invalid/auth/v1";
const time = 1796112000;
const proof = { accessToken: "verified-by-double", supabaseSessionId, challengeStartedAt: time - 5 };
const validClaims = {
  iss: issuer, aud: "authenticated", role: "authenticated", aal: "aal2",
  sub: principalId, session_id: supabaseSessionId, exp: time + 3600,
  amr: [{ method: "totp", timestamp: time - 1 }],
};

function fixture() {
  const state = { now: time, rights: true, active: true, unavailable: false, grant: null as AdminMfaGrant | null };
  const auth = createAdminMfaAuthorizer({
    issuer,
    now: () => state.now,
    async verifyClaims(token) {
      if (state.unavailable) throw new Error("Fournisseur indisponible");
      if (token === proof.accessToken) return validClaims;
      if (token === "wrong-audience") return { ...validClaims, aud: "anon" };
      if (token === "password-only") return { ...validClaims, aal: "aal1" };
      if (token === "other-issuer") return { ...validClaims, iss: "https://elsewhere.invalid/auth/v1" };
      if (token === "old-totp") return { ...validClaims, amr: [{ method: "totp", timestamp: time - 6 }] };
      return null;
    },
    hasCurrentAdminRights: async () => state.rights,
    isSupabaseSessionActive: async () => state.active,
    async insertGrant(grant) {
      if (state.grant) return false;
      state.grant = grant;
      return true;
    },
    readGrant: async () => state.grant,
    async revokeGrant(requested) {
      if (state.grant?.principalId === requested.principalId && state.grant.appSessionId === requested.appSessionId) {
        state.grant = { ...state.grant, revoked: true };
      }
    },
  });
  return { auth, state };
}

const denied = { ok: false, status: 403 };

test("mot de passe seul, session ancienne et preuve non valide sont refusés", async () => {
  const { auth } = fixture();
  assert.deepEqual(await auth.check(null), { ok: false, status: 401 });
  assert.deepEqual(await auth.check(identity), denied);
  for (const accessToken of ["password-only", "wrong-audience", "other-issuer", "old-totp", "unknown-proof"]) {
    assert.deepEqual(await auth.issue(identity, { ...proof, accessToken }), denied);
  }
});

test("preuve AAL2 bornée, liée au principal et aux deux sessions, consommée une fois", async () => {
  const { auth, state } = fixture();
  assert.deepEqual(await auth.issue({ ...identity, principalId: otherId }, proof), denied);
  assert.deepEqual(await auth.issue(identity, { ...proof, supabaseSessionId: otherId }), denied);
  assert.deepEqual(await auth.issue(identity, proof), { ok: true });
  assert.equal(state.grant?.expiresAt, time + 900);
  assert.deepEqual(await auth.check(identity), { ok: true });
  assert.deepEqual(await auth.check({ ...identity, appSessionId: otherId }), denied);
  assert.deepEqual(await auth.issue({ ...identity, appSessionId: otherId }, proof), denied);
  assert.deepEqual(await auth.check({ ...identity, principalId: otherId }), denied);
});

test("deux demandes concurrentes ne reçoivent qu’une autorisation avec un registre à insertion unique", async () => {
  const { auth } = fixture();
  const results = await Promise.all([
    auth.issue(identity, proof),
    auth.issue({ ...identity, appSessionId: otherId }, proof),
  ]);
  assert.equal(results.filter((result) => result.ok).length, 1);
  assert.equal(results.filter((result) => !result.ok && result.status === 403).length, 1);
});

test("révocation du privilège, des droits ou de la session et expiration", async () => {
  const { auth, state } = fixture();
  assert.deepEqual(await auth.issue(identity, proof), { ok: true });
  state.rights = false;
  assert.deepEqual(await auth.check(identity), denied);
  state.rights = true;
  state.active = false;
  assert.deepEqual(await auth.check(identity), denied);
  state.active = true;
  state.now += 900;
  assert.deepEqual(await auth.check(identity), denied);
  state.now = time;
  assert.deepEqual(await auth.revoke(identity), { ok: true });
  assert.deepEqual(await auth.check(identity), denied);
  assert.deepEqual(await auth.issue(identity, proof), denied);
});

test("challenge expiré et panne du fournisseur restent distincts", async () => {
  const { auth, state } = fixture();
  assert.deepEqual(await auth.issue(identity, { ...proof, challengeStartedAt: time - 300 }), denied);
  state.unavailable = true;
  assert.deepEqual(await auth.issue(identity, proof), { ok: false, status: 503 });
  assert.deepEqual(await auth.check(identity), denied);
});

test("le SDK installé valide une signature synthétique et refuse un JWT altéré", async (t) => {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const jwk = { ...publicKey.export({ format: "jwk" }), kid: "local-key", alg: "ES256", use: "sig", key_ops: ["verify"] };
  t.mock.method(globalThis, "fetch", async (input: string) => {
    assert.equal(input, `${issuer}/.well-known/jwks.json`);
    return Response.json({ keys: [jwk] });
  });
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const header = encode({ alg: "ES256", typ: "JWT", kid: jwk.kid });
  const claims = { ...validClaims, exp: Math.floor(Date.now() / 1000) + 60 };
  const payload = encode(claims);
  const signature = sign("sha256", Buffer.from(`${header}.${payload}`), {
    key: privateKey, dsaEncoding: "ieee-p1363",
  }).toString("base64url");
  const verify = createSupabaseMfaVerifier("https://synthetic.invalid", "synthetic-anon-key");
  assert.deepEqual(await verify(`${header}.${payload}.${signature}`), claims);
  const altered = encode({ ...claims, sub: otherId });
  assert.equal(await verify(`${header}.${altered}.${signature}`), null);
});

test("la fermeture bloque une émission en cours et préserve les autres sessions", async () => {
  const grants = new Map<string, AdminMfaGrant>();
  const closed = new Set<string>();
  const active = new Set([supabaseSessionId, otherId]);
  let resumeProof!: () => void;
  const proofPending = new Promise<void>(resolve => { resumeProof = resolve; });
  let now = time;
  let expireDuringCheck = false;
  const authorizer = createAdminMfaAuthorizer({
    issuer, now: () => now,
    async verifyClaims(token) {
      if (token === "delayed") await proofPending;
      return { ...validClaims, session_id: token === "other" ? otherId : supabaseSessionId };
    },
    hasCurrentAdminRights: async () => true,
    async isSupabaseSessionActive(_principal, session) {
      if (expireDuringCheck) now = time + 900;
      return active.has(session);
    },
    async insertGrant(grant) {
      if (closed.has(grant.appSessionId) || grants.has(grant.appSessionId)) return false;
      grants.set(grant.appSessionId, grant);
      return true;
    },
    readGrant: async session => grants.get(session) ?? null,
    async revokeGrant(requested) {
      closed.add(requested.appSessionId);
      const grant = grants.get(requested.appSessionId);
      if (grant) {
        grants.set(requested.appSessionId, { ...grant, revoked: true });
        active.delete(grant.supabaseSessionId);
      }
    },
  });
  const second = { principalId, appSessionId: otherId };
  assert.deepEqual(await authorizer.issue(second, { ...proof, accessToken: "other", supabaseSessionId: otherId }), { ok: true });
  const issuing = authorizer.issue(identity, { ...proof, accessToken: "delayed" });
  assert.deepEqual(await authorizer.revoke(identity), { ok: true });
  resumeProof();
  assert.deepEqual(await issuing, denied);
  assert.deepEqual(await authorizer.check(second), { ok: true });

  expireDuringCheck = true;
  assert.deepEqual(await authorizer.check(second), denied);
  assert.deepEqual(await authorizer.revoke(second), { ok: true });
  assert.deepEqual(await authorizer.revoke(second), { ok: true });
  assert.equal(active.has(otherId), false);
});

test("Auth.js ne transmet pas les cookies de déconnexion pendant une panne du registre", async () => {
  const { Auth } = await import("@auth/core");
  const { encode } = await import("@auth/core/jwt");
  const { NextRequest } = nativeRequire("next/server");
  const source = ts.transpileModule(readFileSync(new URL("../server/auth/authOptions.ts", import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true },
  }).outputText;
  const secret = "synthetic-session-test-secret";
  const cookieName = "authjs.session-token";
  const origin = "http://127.0.0.1:3100";
  const revoked: string[] = [];
  let unavailable = true;
  const env = { PLANETLS_ADMIN_MFA: "local-pilot" };
  let enteredClose!: () => void;
  const closeStarted = new Promise<void>(resolve => { enteredClose = resolve; });
  let allowClose!: () => void;
  const pendingClose = new Promise<void>(resolve => { allowClose = resolve; });
  const exports = {} as { handlers: Record<"GET" | "POST", (request: Request) => Promise<Response>> };
  new Function("require", "exports", "process", source)((name: string) => {
    if (name === "next-auth") return (config: Parameters<typeof Auth>[1]) => {
      const handle = (request: Request) => Auth(request, {
        ...config, secret, providers: [], basePath: "/api/auth", logger: { error() {} },
      });
      return { handlers: { GET: handle, POST: handle } };
    };
    if (name.startsWith("next-auth/providers/")) return () => ({});
    if (name === "@supabase/supabase-js") return { createClient: () => ({}) };
    if (name === "@/app/utils/roles" || name === "@/server/logging/authDebug") return {};
    if (name === "./adminMfaRuntime") return { getAdminMfaRuntime: () => ({ authorizer: {
      async revoke(identity: { appSessionId: string }) {
        revoked.push(identity.appSessionId);
        if (identity.appSessionId === appSessionId && unavailable) {
          enteredClose();
          await pendingClose;
          return { ok: false, status: 503 };
        }
        return { ok: true };
      },
    } }) };
    return nativeRequire(name);
  }, exports, { env });
  const csrf = await exports.handlers.GET(new NextRequest(origin + "/api/auth/csrf"));
  const csrfToken = (await csrf.json()).csrfToken;
  const csrfCookie = csrf.headers.getSetCookie().find(value => value.startsWith("authjs.csrf-token="))?.split(";")[0];
  assert.ok(csrfCookie);
  async function signOut(sessionId: string, csrfValue: string, json = true) {
    const session = await encode({ secret, salt: cookieName, token: { id: principalId, planetlsSessionId: sessionId } });
    return exports.handlers.POST(new NextRequest(origin + "/api/auth/signout", {
      method: "POST",
      headers: { cookie: csrfCookie + "; " + cookieName + "=" + session,
        ...(json ? { "X-Auth-Return-Redirect": "1" } : {}) },
      body: new URLSearchParams({ csrfToken: csrfValue, callbackUrl: origin + "/login" }),
    }));
  }
  await signOut(appSessionId, "invalid-csrf");
  assert.deepEqual(revoked, []);

  const failedRequest = signOut(appSessionId, csrfToken);
  await closeStarted;
  const successful = await signOut(otherId, csrfToken);
  assert.equal(successful.status, 200);
  assert.ok(successful.headers.getSetCookie().some(value => value.startsWith(cookieName + "=;")));
  allowClose();
  const failed = await failedRequest;
  assert.equal(failed.status, 503);
  assert.deepEqual(failed.headers.getSetCookie(), []);
  const failureBody = await failed.json();
  assert.equal(failureBody.error, "MFA_SIGNOUT_UNAVAILABLE");
  const retryPage = await exports.handlers.GET(new NextRequest(origin + failureBody.url));
  assert.equal(retryPage.status, 503);
  assert.match(await retryPage.text(), /Réessayer la déconnexion/);

  const nativeFailure = await signOut(appSessionId, csrfToken, false);
  assert.equal(nativeFailure.status, 503);
  assert.match(nativeFailure.headers.get("content-type") ?? "", /text\/html/);
  assert.deepEqual(nativeFailure.headers.getSetCookie(), []);

  unavailable = false;
  const retried = await signOut(appSessionId, csrfToken);
  assert.equal(retried.status, 200);
  assert.ok(retried.headers.getSetCookie().some(value => value.startsWith(cookieName + "=;")));

  env.PLANETLS_ADMIN_MFA = "";
  const previousCalls = revoked.length;
  assert.equal((await signOut(appSessionId, csrfToken)).status, 200);
  assert.equal(revoked.length, previousCalls);
});
