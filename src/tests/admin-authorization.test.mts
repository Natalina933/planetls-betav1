import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import ts from "typescript";
import { encode, getToken as realGetToken } from "next-auth/jwt";

const native = createRequire(import.meta.url);
const { NextRequest, NextResponse } = native("next/server");
const ID = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const SECRET = "synthetic-admin-authorization-only-secret";
const PRIVATE = "private-transport-secret-must-not-leak";
const row = (overrides = {}) => ({ id: ID, role: "admin", status: "active", ...overrides });
const compiled = new Map<string, string>();

type Options = {
  token?: Record<string, unknown> | null;
  session?: unknown;
  profile?: unknown;
  readError?: unknown;
  readThrows?: boolean;
  authThrows?: boolean;
  tokenThrows?: boolean;
  realJwt?: boolean;
  targetRole?: string;
  businessError?: boolean;
  connectionError?: Error;
  mfa?: "required" | "valid" | "unavailable";
  mfaRequired?: string;
  mfaMode?: string;
  stagingMfaApproved?: string;
  realMixedContext?: boolean;
  linkedProfile?: Record<string, unknown>;
  limited?: boolean;
  mfaProvider?: Record<string, unknown>;
};

function fixture(options: Options = {}) {
  let profile = Object.hasOwn(options, "profile") ? options.profile : row();
  const calls = { rights: [] as string[], business: [] as unknown[][], logs: [] as unknown[], mixed: 0, mfa: [] as unknown[] };
  const modules = new Map<string, Record<string, any>>();
  const query = {
    select: () => query,
    eq: (_column: string, id: string) => { calls.rights.push(id); return query; },
    maybeSingle: async () => {
      if (options.readThrows) throw new Error(PRIVATE);
      return { data: profile, error: options.readError ?? null };
    },
  };
  function businessQuery(table: string) {
    calls.business.push(["from", table]);
    const chain: any = new Proxy({}, {
      get: (_target, key: string) => {
        if (key === "then") return (resolve: (value: unknown) => unknown) => Promise.resolve({ data: [], error: null, count: 0 }).then(resolve);
        if (key === "single" || key === "maybeSingle") return async () => ({ data: { id: OTHER, role: options.targetRole ?? "owner", category: "proprietaire" }, error: null });
        return (...args: unknown[]) => { calls.business.push([key, ...args]); return chain; };
      },
    });
    return chain;
  }
  const businessDb = {
    from: businessQuery,
    storage: { from: () => ({
      list: async (path: string) => {
        calls.business.push(["storage-list", path]);
        return { data: path ? [{ name: "draft.jpg", created_at: "2020-01-01T00:00:00Z" }] : [{ name: "fixture" }], error: null };
      },
      remove: async (paths: string[]) => { calls.business.push(["storage-remove", paths]); return { error: null }; },
    }) },
  };
  const loadPayload = async () => {
    calls.business.push(["load-payload"]);
    if (options.businessError) throw new Error(PRIVATE);
    return { source: "synthetic" };
  };

  function execute(file: string): Record<string, any> {
    if (modules.has(file)) return modules.get(file)!;
    let code = compiled.get(file);
    if (!code) {
      code = ts.transpileModule(readFileSync(new URL(`../${file}`, import.meta.url), "utf8"), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
      }).outputText;
      compiled.set(file, code);
    }
    const exports = {};
    modules.set(file, exports);
    function requireModule(id: string): unknown {
      if (id === "server-only") return {};
      if (id === "next/headers") return { headers: async () => new Headers() };
      if (id === "next/server") return { NextRequest, NextResponse, connection: async () => {
        if (options.connectionError) throw options.connectionError;
      } };
      if (id === "next-auth/jwt") return { getToken: async (args: Parameters<typeof realGetToken>[0]) => {
        if (options.tokenThrows) throw new Error(PRIVATE);
        if (options.realJwt) return realGetToken(args);
        return options.token === undefined ? { id: ID, role: "admin", status: "active" } : options.token;
      } };
      if (id === "./authOptions" || id === "@/server/auth/authOptions") return { auth: async () => {
        if (options.authThrows) throw new Error(PRIVATE);
        return options.session ?? null;
      } };
      if (id === "./principalRights" || id === "@/server/auth/principalRights") return execute("server/auth/principalRights.ts");
      if (id === "./adminMfaPolicy" || id === "@/server/auth/adminMfaPolicy") return execute("server/auth/adminMfaPolicy.ts");
      if (id === "@/server/admin/dailyPilotage") return execute("server/admin/dailyPilotage.ts");
      if (id === "@/server/admin/dailyPilotageRegistry") return { loadDailyPilotageRegistry: loadPayload };
      if (id.endsWith("/developpement/dailyPlanning")) return execute("app/dashboard/admin/(product-tech)/developpement/dailyPlanning.ts");
      if (id.endsWith("/developpement/taskGovernance.ts") || id === "./taskGovernance.ts") {
        return execute("app/dashboard/admin/(product-tech)/developpement/taskGovernance.ts");
      }
      if (id === "node:crypto") return native(id);
      if (id === "./adminMfaRuntime" || id === "@/server/auth/adminMfaRuntime") return { getAdminMfaRuntime: () => ({ authorizer: {
        async check(identity: unknown) {
          calls.mfa.push(identity);
          if (options.mfa === "valid") return { ok: true };
          return { ok: false, status: options.mfa === "unavailable" ? 503 : 403 };
        },
      }, async reserveAttempt() { return !options.limited; }, ...options.mfaProvider }) };
      if (id === "../../app/utils/roles" || id === "@/app/utils/roles") return execute("app/utils/roles.ts");
      if (id === "../db/dbServer") return { db: { from: () => query }, isSupabaseServerConfigured: true };
      if (id === "./adminAccess" && file.startsWith("server/auth/")) return execute("server/auth/adminAccess.ts");
      if (id === "@/server/auth/adminAccess") return execute("server/auth/adminAccess.ts");
      if (id === "@/server/auth/roleGuards") return execute("server/auth/roleGuards.ts");
      if (id === "./apiAuth") return { getApiAuthContext: async (...args: unknown[]) => {
        calls.mixed++;
        if (options.realMixedContext) return execute("server/auth/apiAuth.ts").getApiAuthContext(...args);
        return { userId: OTHER, role: "owner", isAdmin: false, activeProfileId: OTHER };
      } };
      if (id === "@/supabase/supabase-js" || id === "@supabase/supabase-js") return { createClient: () => {
        calls.business.push(["create-client"]); return businessDb;
      } };
      if (id === "@/app/lib/apiAuth") return execute("server/auth/apiAuth.ts");
      if (id === "@/app/lib/dbServer" && file === "server/auth/apiAuth.ts") return {
        db: { from: () => ({ select: () => ({ eq: () => ({
          maybeSingle: async () => ({ data: options.linkedProfile ?? null, error: null }),
        }) }) }) },
      };
      if (id === "@/app/lib/dbServer") return { db: businessDb };
      if (id === "@/server/db/dbServer") return { db: businessDb };
      if (id === "zod") return native(id);
      if (id === "@/app/api/_shared/untypedSupabase") return { asLooseSupabaseClient: (value: unknown) => value };
      if (id === "@/server/prompt-library") return { loadPromptLibrary: loadPayload };
      if (id.endsWith("/developpement/workspaceData")) return { loadProjectAdvisorViewForAdmin: loadPayload };
      if (id === "./actions") return execute("app/api/admin/control-tower/actions.ts");
      if (["./health", "./missionHealth", "@/server/admin/problems", "@/server/admin/problemDetectors", "@/app/lib/commercialWorkflow"].includes(id)) return {};
      if (["./shared", "@/app/lib/activationKpis", "@/server/auth/devWorkspace"].includes(id)) return {};
      if (id === "react") return { cache: (fn: unknown) => fn }; // React render-pass caching is not simulated.
      if (id === "react/jsx-runtime") return native(id);
      if (id === "next/navigation") return { redirect: (path: string) => { throw new Error(`redirect:${path}`); } };
      if (id === "../../adminAccess" || id === "./adminAccess") return execute("app/dashboard/admin/adminAccess.ts");
      if (id === "node:path") return native(id);
      if (id === "node:util") return native(id);
      if (id === "node:child_process") return { execFile: () => { calls.business.push(["git"]); throw new Error("Unexpected Git execution"); } };
      if (id === "node:fs" || id === "node:fs/promises") {
        const read = async () => { calls.business.push(["read-file"]); throw new Error("Unexpected document read"); };
        return { promises: { readFile: read, stat: read, access: read }, readFile: read };
      }
      if (id === "./spaceProgressData" || id === "./socleProgressData") {
        const unexpectedProgressRead = () => {
          calls.business.push(["development-progress", id]);
          throw new Error("Unexpected development progress read");
        };
        return { computeSpaceProgress: unexpectedProgressRead, parseSoclePresentation: unexpectedProgressRead };
      }
      if (id.endsWith(".scss")) return {};
      if (id.startsWith("@/components/") || id.startsWith("@/features/") || id === "lucide-react" || id === "next/link") return {};
      if (["./architectureDecisions", "./DecisionCenterPage", "../../adminNavigation", "./PersonasView", "./personaCoverage", "../pilotage/economic-model/sharedFinancialReference", "./developerLog", "./MasterPlanViewer", "./masterPlan", "./missionControl", "./roadmap", "./technicalMemory"].includes(id)) return {};
      throw new Error(`Unexpected import ${id} in ${file}`);
    }
    new Function("require", "exports", "process", "console", code)(requireModule, exports, {
      env: { NEXTAUTH_SECRET: SECRET, SUPABASE_URL: "http://127.0.0.1:54321", NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321", SUPABASE_SERVICE_ROLE_KEY: "synthetic-only",
        PLANETLS_ADMIN_MFA: options.mfaMode ?? (options.mfa ? "local-pilot" : undefined),
        PLANETLS_ADMIN_MFA_REQUIRED: options.mfaRequired, PLANETLS_STAGING_MFA_APPROVED: options.stagingMfaApproved,
        AUTH_URL: "http://127.0.0.1:3100" },
      cwd: () => "synthetic-workspace",
    }, { error: (...args: unknown[]) => calls.logs.push(args), warn: (...args: unknown[]) => calls.logs.push(args) });
    return exports;
  }
  function request(method = "GET", cookie = `planetls_active_profile_id=${OTHER}`, body: unknown = { userId: OTHER, principalProfileId: OTHER, role: "super_admin" }) {
    return new NextRequest(`http://localhost/api/admin/test?userId=${OTHER}&role=super_admin`, {
      method, headers: { cookie, "content-type": "application/json" }, ...(method !== "GET" ? { body: JSON.stringify(body) } : {}),
    });
  }
  return { execute, calls, request, setProfile: (value: unknown) => { profile = value; } };
}

const handlers = [
  ["users/[id]", "GET"], ["users/[id]", "PATCH"], ["providers/validation", "GET"],
  ["prompt-library", "GET"], ["overview", "GET"], ["operations", "GET"],
  ["project-advisor", "GET"], ["housing-photos/cleanup", "POST"],
  ["control-tower", "GET"], ["control-tower", "POST"],
] as const;

test("planning partagé : droits courants et MFA obligatoires, stockage fermé", async () => {
  const token = { id: ID, planetlsSessionId: OTHER, planetlsSessionExpiresAt: Math.floor(Date.now() / 1000) + 60 };
  for (const [options, status, code] of [
    [{ token: null }, 401, "UNAUTHENTICATED"],
    [{ token, profile: row({ role: "owner" }) }, 403, "FORBIDDEN"],
    [{ token }, 503, "ACCESS_UNAVAILABLE"],
    [{ token, mfa: "required" }, 403, "FORBIDDEN"],
    [{ token, mfa: "valid" }, 503, "STORAGE_UNAVAILABLE"],
  ] as const) {
    const f = fixture(options);
    const response = await f.execute("app/api/admin/daily-pilotage/route.ts").GET(f.request());
    assert.equal(response.status, status);
    assert.deepEqual(await response.json(), { code });
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.deepEqual(f.calls.business, []);
  }
});

test("MFA obligatoire indisponible : refus en API et session serveur sans accès métier", async () => {
  for (const options of [
    { mfaRequired: "true" },
    { mfaRequired: "true", mfaMode: "staging" },
    { mfaRequired: "true", mfaMode: "staging-pilot" },
    { mfaRequired: "tru" },
  ]) {
    const f = fixture({ ...options, session: { user: { id: ID, role: "admin" } } });
    const result = await f.execute("server/auth/adminAccess.ts").resolveAdminSessionAccess();
    assert.deepEqual(result, { ok: false, status: 503 });
    const response = await f.execute("app/api/admin/prompt-library/route.ts").GET(f.request());
    assert.equal(response.status, 503);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.deepEqual(f.calls.business, []);
    assert.deepEqual(f.calls.mfa, []);
  }
});

test("pilote staging : le même grant lié est obligatoire pour les pages et API Administration", async () => {
  const token = { id: ID, planetlsSessionId: OTHER, planetlsSessionExpiresAt: Math.floor(Date.now() / 1000) + 60 };
  for (const [mfa, status] of [["required", 403], ["unavailable", 503], ["valid", 200]] as const) {
    const f = fixture({ mfa, mfaMode: "staging-pilot", mfaRequired: "true", stagingMfaApproved: "true", token,
      session: { user: { id: ID, role: "admin" } } });
    const access = await f.execute("server/auth/adminAccess.ts").resolveAdminSessionAccess();
    assert.equal(access.ok ? 200 : access.status, status);
    const response = await f.execute("app/api/admin/prompt-library/route.ts").GET(f.request());
    assert.equal(response.status, status);
    assert.deepEqual(f.calls.mfa, Array(2).fill({ principalId: ID, appSessionId: OTHER }));
    if (status !== 200) assert.deepEqual(f.calls.business, []);
  }
});

test("pilote MFA : dix méthodes Administration refusent une session ancienne avant les accès métier", async () => {
  const f = fixture({ mfa: "required" });
  for (const [path, method] of handlers) {
    const handler = f.execute(`app/api/admin/${path}/route.ts`)[method];
    const response = await handler(f.request(method), { params: Promise.resolve({ id: OTHER }) });
    assert.equal(response.status, 403, `${method} ${path}`);
    assert.equal((await response.json()).code, "MFA_REQUIRED");
  }
  assert.equal(f.calls.business.length, 0);
  assert.equal(f.calls.mfa.length, 0);
});

test("pilote MFA : le garde refuse une session qui expire pendant la vérification", async (t) => {
  const expiresAt = 1796112000;
  const clock = t.mock.method(Date, "now", () => (expiresAt - 1) * 1000);
  const f = fixture({
    mfa: "valid",
    token: { id: ID, role: "admin", planetlsSessionId: OTHER, planetlsSessionExpiresAt: expiresAt },
    mfaProvider: { authorizer: {
      async check(identity: unknown) {
        assert.deepEqual(identity, { principalId: ID, appSessionId: OTHER });
        await Promise.resolve();
        clock.mock.mockImplementation(() => expiresAt * 1000);
        return { ok: true };
      },
    } },
  });
  const handler = f.execute("app/api/admin/prompt-library/route.ts").GET;
  const response = await handler(f.request());
  assert.equal(response.status, 403);
  assert.equal((await response.json()).code, "MFA_REQUIRED");
  assert.deepEqual(f.calls.business, []);
});

test("pilote MFA : le garde mixte vérifie la session du principal et préserve le propriétaire", async () => {
  const token = { id: ID, role: "admin", planetlsSessionId: OTHER, planetlsSessionExpiresAt: Math.floor(Date.now() / 1000) + 60 };
  for (const mfa of ["required", "valid", "unavailable"] as const) {
    const f = fixture({ mfa, mfaRequired: "true", realMixedContext: true, token });
    const result = await f.execute("server/auth/roleGuards.ts").requireApiRole(f.request(), new Set(["owner", "admin"]));
    if (mfa === "valid") assert.equal(result.ok, true);
    else assert.equal(result.response.status, mfa === "required" ? 403 : 503);
    assert.deepEqual(f.calls.mfa, [{ principalId: ID, appSessionId: OTHER }]);
  }
  const owner = fixture({ mfa: "required" });
  const result = await owner.execute("server/auth/roleGuards.ts").requireApiRole(owner.request(), new Set(["owner", "admin"]));
  assert.equal(result.auth.role, "owner");
  assert.equal(owner.calls.mfa.length, 0);
});

test("les refus mixtes précèdent toute lecture ou écriture métier", async () => {
  const cases: { options: Options; status: number }[] = [
    { options: { profile: row({ role: "concierge" }) }, status: 403 },
    { options: { profile: row({ status: "suspended" }) }, status: 403 },
    { options: { profile: null }, status: 401 },
    { options: { readError: new Error(PRIVATE) }, status: 503 },
    { options: { mfa: "required" }, status: 403 },
    { options: { mfaRequired: "true" }, status: 503 },
    { options: { token: { id: ID, role: "owner" } }, status: 403 },
    { options: {
      token: { id: ID, role: "concierge", email: "fixture@example.invalid" },
      profile: row({ role: "concierge" }),
      linkedProfile: { id: OTHER, role: "admin", email: "fixture@example.invalid" },
    }, status: 403 },
  ];
  for (const { options, status } of cases) {
    const f = fixture({ ...options, realMixedContext: true });
    const read = await f.execute("app/api/concierge/team/route.ts").GET(f.request());
    const write = await f.execute("app/api/concierge/team/[id]/route.ts").PATCH(
      f.request("PATCH", undefined, { name: "Équipe fictive" }), { params: Promise.resolve({ id: OTHER }) },
    );
    assert.equal(read.status, status);
    assert.equal(write.status, status);
    assert.deepEqual(f.calls.business, []);
    if (options.token?.role !== "owner" && !options.linkedProfile) {
      assert.deepEqual(f.calls.rights, [ID, ID]);
    }
  }
});

test("l’équipe utilise le rôle administratif courant ou le filtre du profil métier", async () => {
  for (const mfa of [undefined, "valid"] as const) {
    const f = fixture({
      realMixedContext: true, mfa,
      token: { id: ID, role: "super_admin", planetlsSessionId: OTHER,
        planetlsSessionExpiresAt: Math.floor(Date.now() / 1000) + 60 },
    });
    const req = f.request();
    const context = await f.execute("server/auth/apiAuth.ts").getApiAuthContext(req);
    assert.equal(context.role, "admin");
    assert.equal(context.isAdmin, true);
    assert.equal((await f.execute("app/api/concierge/team/route.ts").GET(req)).status, 200);
    assert.ok(f.calls.business.some(call => call[1] === "concierge_team_members"));
    assert.ok(!f.calls.business.some(call => call[1] === "concierge_profile_id"));
  }
  const f = fixture({
    realMixedContext: true, token: { id: ID, role: "owner", email: "fixture@example.invalid" },
    linkedProfile: { id: OTHER, role: "concierge", email: "fixture@example.invalid" },
  });
  assert.equal((await f.execute("app/api/concierge/team/route.ts").GET(f.request())).status, 200);
  assert.ok(f.calls.business.some(call => call[0] === "eq" && call[1] === "concierge_profile_id" && call[2] === OTHER));
  const write = await f.execute("app/api/concierge/team/[id]/route.ts").PATCH(
    f.request("PATCH", undefined, { name: "Équipe fictive" }), { params: Promise.resolve({ id: ID }) },
  );
  assert.equal(write.status, 200);
  const updateIndex = f.calls.business.findIndex(call => call[0] === "update");
  assert.ok(updateIndex >= 0);
  assert.ok(f.calls.business.slice(updateIndex).some(
    call => call[0] === "eq" && call[1] === "concierge_profile_id" && call[2] === OTHER,
  ));
  assert.deepEqual(f.calls.rights, []);
});

test("le contexte direct refuse la lecture des événements après rétrogradation", async () => {
  const f = fixture({ realMixedContext: true, profile: row({ role: "owner" }) });
  assert.equal((await f.execute("app/api/workflow-events/route.ts").GET(f.request())).status, 401);
  assert.deepEqual(f.calls.rights, [ID]);
  assert.deepEqual(f.calls.business, []);
});

test("pilote MFA : le point d’entrée refuse l’origine étrangère, la session ancienne et la limite atteinte", async () => {
  const url = "http://127.0.0.1:3100/api/auth/administration-mfa";
  const makeRequest = (origin: string) => new NextRequest(url, {
    method: "POST",
    headers: { origin, host: new URL(url).host, "content-type": "application/json" },
    body: JSON.stringify({ action: "list", password: "synthetique" }),
  });
  const file = "app/api/auth/administration-mfa/route.ts";
  const old = fixture({ mfa: "required" });
  const handler = old.execute(file).POST;
  assert.equal((await handler(makeRequest("https://elsewhere.invalid"))).status, 403);
  assert.equal((await handler(makeRequest(new URL(url).origin))).status, 401);
  const token = { id: ID, role: "admin", planetlsSessionId: OTHER, planetlsSessionExpiresAt: Math.floor(Date.now() / 1000) + 60 };
  const limited = fixture({ mfa: "required", token, limited: true });
  const response = await limited.execute(file).POST(makeRequest(new URL(url).origin));
  assert.equal(response.status, 429);
  assert.equal(response.headers.get("cache-control"), "no-store");
});

test("pilote MFA : enrôlement autorisé et émission après un code accepté par le fournisseur simulé", async () => {
  const origin = "http://127.0.0.1:3100";
  const token = { id: ID, role: "admin", email: "fixture@example.invalid",
    planetlsSessionId: OTHER, planetlsSessionExpiresAt: Math.floor(Date.now() / 1000) + 60 };
  const factorId = "33333333-3333-4333-8333-333333333333";
  let issued = 0;
  let localSignOuts = 0;
  let closeError = false;
  let factor: { id: string; factor_type: string; status: string } | null = null;
  const f = fixture({ mfa: "required", token, mfaProvider: {
    authorizer: {
      check: async () => ({ ok: false, status: 403 }),
      issue: async () => { issued++; return { ok: true }; },
    },
    canEnroll: async () => true,
    reserveEnrollment: async () => true,
    verifyClaims: async () => ({ sub: ID, session_id: OTHER }),
    now: () => 1,
    newAuthClient: () => ({
      auth: {
        signInWithPassword: async () => ({ data: { user: { id: ID }, session: { access_token: "mock-aal1" } }, error: null }),
        signOut: async ({ scope }: { scope: string }) => {
          assert.equal(scope, "local");
          localSignOuts++;
          return { error: closeError ? new Error(PRIVATE) : null };
        },
        mfa: {
          listFactors: async () => ({ data: { all: factor ? [factor] : [] }, error: null }),
          enroll: async () => {
            factor = { id: factorId, factor_type: "totp", status: "unverified" };
            return { data: { id: factorId, totp: { secret: "synthetique", qr_code: "data:image/svg+xml;utf-8,<svg/>" } }, error: null };
          },
          challengeAndVerify: async ({ code }: { code: string }) => code === "123456" ?
            { data: { access_token: "mock-aal2" }, error: null } : { data: null, error: { status: 422 } },
        },
      },
    }),
  } });
  const invoke = (action: string, code = "") => f.execute("app/api/auth/administration-mfa/route.ts").POST(
    new NextRequest(origin + "/api/auth/administration-mfa", {
      method: "POST", headers: { origin, host: new URL(origin).host, "content-type": "application/json" },
      body: JSON.stringify({ action, password: "synthetique", factorId, code }),
    }),
  );
  const enrollment = await invoke("enroll");
  assert.equal(enrollment.status, 200);
  assert.equal((await enrollment.json()).factorId, factorId);
  assert.equal((await invoke("verify", "000000")).status, 403);
  assert.equal(issued, 0);
  assert.equal((await invoke("verify", "123456")).status, 200);
  assert.equal(issued, 1);
  assert.equal(localSignOuts, 2);
  closeError = true;
  const failedClose = await invoke("list");
  assert.equal(failedClose.status, 503);
  assert.ok(!(await failedClose.text()).includes(PRIVATE));
});

const refused = [
  { name: "unauthenticated", options: { token: null }, status: 401 },
  { name: "owner with stale admin claim", options: { profile: row({ role: "owner" }) }, status: 403 },
  { name: "suspended administrator", options: { profile: row({ status: "suspended" }) }, status: 403 },
  { name: "deleted administrator", options: { profile: row({ status: "deleted" }) }, status: 403 },
  { name: "missing current profile", options: { profile: null }, status: 401 },
  { name: "unknown role", options: { profile: row({ role: "unknown" }) }, status: 403 },
  { name: "unknown status", options: { profile: row({ status: "unknown" }) }, status: 403 },
  { name: "identity absent despite sub and admin role", options: { token: { sub: OTHER, role: "admin" } }, status: 401 },
  { name: "malformed application identity", options: { token: { id: "not-a-profile-id", role: "admin" } }, status: 401 },
  { name: "principal mismatch", options: { profile: row({ id: OTHER }) }, status: 503 },
  { name: "incomplete profile", options: { profile: { id: ID } }, status: 403 },
  { name: "private DB error", options: { readError: { message: PRIVATE } }, status: 503 },
  { name: "thrown DB error", options: { readThrows: true }, status: 503 },
  { name: "authentication exception", options: { token: null, authThrows: true }, status: 503 },
  { name: "JWT reader exception", options: { tokenThrows: true }, status: 503 },
] satisfies Array<{ name: string; options: Options; status: number }>;

for (const scenario of refused) test(`${scenario.name}: all admin handlers deny before business actions`, async () => {
  const f = fixture(scenario.options);
  for (const [route, method] of handlers) {
    const response = await f.execute(`app/api/admin/${route}/route.ts`)[method](f.request(method), { params: Promise.resolve({ id: OTHER }) });
    assert.equal(response.status, scenario.status, `${method} ${route}`);
    assert.doesNotMatch(await response.text(), new RegExp(`${PRIVATE}|${OTHER}|synthetic-only`));
  }
  // This admin-only action lives outside /api/admin, but shares the same guard.
  const providerResponse = await f.execute("app/api/provider/profile-documents/[id]/route.ts").PATCH(f.request("PATCH"), { params: Promise.resolve({ id: OTHER }) });
  assert.equal(providerResponse.status, scenario.status);
  for (const [path, method] of [["kpis/overview", "GET"], ["onboarding-events", "GET"], ["services/services-catalog", "POST"]] as const) {
    const response = await f.execute(`app/api/${path}/route.ts`)[method](f.request(method));
    assert.equal(response.status, scenario.status, `${method} ${path}`);
    assert.doesNotMatch(await response.text(), new RegExp(PRIVATE));
  }
  assert.deepEqual(f.calls.business, []);
  assert.deepEqual(f.calls.logs, []);
  assert.equal(f.calls.mixed, 0);
  assert.ok(f.calls.rights.every((id) => id === ID));
});

for (const role of ["admin", "super_admin"]) test(`active ${role}: real guard, read handlers and cleanup remain usable`, async () => {
  const f = fixture({ profile: row({ role }), token: { id: ID, role: "owner" } });
  const guard = await f.execute("server/auth/adminAccess.ts").requireAdminApiAccess(f.request());
  assert.deepEqual(guard, { ok: true, auth: { userId: ID, sessionUserId: ID, role, isAdmin: true } });
  for (const route of ["prompt-library", "project-advisor"]) {
    const response = await f.execute(`app/api/admin/${route}/route.ts`).GET(f.request());
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { source: "synthetic" });
  }
  const cleanup = await f.execute("app/api/admin/housing-photos/cleanup/route.ts").POST(new NextRequest("http://localhost/api/admin/housing-photos/cleanup?dryRun=false", { method: "POST" }));
  assert.equal(cleanup.status, 200);
  assert.equal((await cleanup.json()).removed, 1);
  assert.ok(f.calls.business.some(([action]) => action === "storage-remove"));
  assert.equal(f.calls.mixed, 0);
});

test("current super-admin restrictions survive an old super-admin JWT", async () => {
  const f = fixture({ token: { id: ID, role: "super_admin" }, profile: row({ role: "admin" }), targetRole: "super_admin" });
  const response = await f.execute("app/api/admin/users/[id]/route.ts").PATCH(f.request("PATCH"), { params: Promise.resolve({ id: OTHER }) });
  assert.equal(response.status, 403);
  assert.ok(!f.calls.business.some(([action]) => action === "update"));
});

test("an authorized account update keeps the existing handler behavior", async () => {
  const f = fixture({ profile: row({ role: "super_admin" }) });
  const response = await f.execute("app/api/admin/users/[id]/route.ts").PATCH(f.request("PATCH", "", { status: "suspended" }), { params: Promise.resolve({ id: OTHER }) });
  assert.equal(response.status, 200);
  assert.ok(f.calls.business.some(([action]) => action === "update"));
  assert.deepEqual(f.calls.rights, [ID]);
});

test("admin-only guard respects a super-admin-only role set", async () => {
  const f = fixture();
  const guard = await f.execute("server/auth/roleGuards.ts").requireApiRole(f.request(), new Set(["super_admin"]));
  assert.equal(guard.ok, false);
  assert.equal(guard.response.status, 403);
});

test("mixed business guards retain their existing profile-selection behavior", async () => {
  const f = fixture({ profile: null });
  const guard = await f.execute("server/auth/roleGuards.ts").requireApiRole(f.request(), new Set(["owner", "admin"]));
  assert.equal(guard.ok, true);
  assert.equal(guard.auth.userId, OTHER);
  assert.equal(f.calls.mixed, 1);
  assert.deepEqual(f.calls.rights, []);
});

test("successive requests revalidate downgrade and suspension without cached rights", async () => {
  const f = fixture();
  const gate = f.execute("server/auth/adminAccess.ts").requireAdminApiAccess;
  assert.equal((await gate(f.request())).ok, true);
  f.setProfile(row({ role: "owner" }));
  assert.equal((await gate(f.request())).response.status, 403);
  f.setProfile(row({ status: "suspended" }));
  assert.equal((await gate(f.request())).response.status, 403);
  assert.deepEqual(f.calls.rights, [ID, ID, ID]);
});

test("the installed JWT verifier rejects expired and invalid tokens", async () => {
  for (const cookieValue of ["invalid", await encode({ token: { id: ID, role: "admin" }, secret: SECRET, salt: "authjs.session-token", maxAge: -3600 })]) {
    const f = fixture({ realJwt: true });
    const result = await f.execute("server/auth/adminAccess.ts").requireAdminApiAccess(f.request("GET", `authjs.session-token=${cookieValue}`));
    assert.equal(result.response.status, 401);
    assert.deepEqual(f.calls.rights, []);
  }
  const token = await encode({ token: { id: ID, role: "admin" }, secret: SECRET, salt: "authjs.session-token" });
  const f = fixture({ realJwt: true });
  assert.equal((await f.execute("server/auth/adminAccess.ts").requireAdminApiAccess(f.request("GET", `authjs.session-token=${token}`))).ok, true);
});

test("the session fallback checks principal ID and current rights", async () => {
  const f = fixture({ token: null, session: { user: { id: ID, role: "admin" } }, profile: row({ role: "owner" }) });
  assert.equal((await f.execute("server/auth/adminAccess.ts").requireAdminApiAccess(f.request())).response.status, 403);
});

for (const scenario of [
  { profile: row({ role: "owner" }), expected: /redirect:\/unauthorized/ },
  { profile: row({ status: "suspended" }), expected: /redirect:\/unauthorized/ },
  { profile: null, expected: /redirect:\/login/ },
  { readError: { message: PRIVATE }, expected: /Vérification des droits administratifs indisponible/ },
]) test(`server layout and sensitive pages deny before reads: ${String(scenario.expected)}`, async () => {
  const f = fixture({ ...scenario, session: { user: { id: ID, role: "admin", name: "Synthetic" } } });
  for (const path of [
    "layout.tsx", "(product-tech)/decisions-architecture/page.tsx", "(business)/modele-financier/page.tsx", "(product-tech)/developpement/page.tsx", "(business)/personas/page.tsx",
  ]) {
    await assert.rejects(() => f.execute(`app/dashboard/admin/${path}`).default({ children: "private" }), scenario.expected);
  }
  assert.deepEqual(f.calls.business, []);
  assert.deepEqual(f.calls.logs, []);
});

test("admin prerender interruption propagates before authentication and private reads", async () => {
  const interruption = new Error("synthetic Next.js prerender interruption");
  const f = fixture({ connectionError: interruption, authThrows: true });
  await assert.rejects(
    () => f.execute("app/dashboard/admin/adminAccess.ts").requireAdminAccess(),
    (error) => error === interruption,
  );
  assert.deepEqual(f.calls.rights, []);
  assert.deepEqual(f.calls.business, []);
});

test("server admin access preserves authorized session presentation with current role", async () => {
  const f = fixture({ session: { expires: "2030-01-01", user: { id: ID, role: "super_admin", status: "suspended", name: "Synthetic", email: "fixture@example.invalid" } } });
  const session = await f.execute("app/dashboard/admin/adminAccess.ts").requireAdminAccess();
  assert.equal(session.user.role, "admin");
  assert.equal(session.user.status, "active");
  assert.equal(session.user.name, "Synthetic");
  assert.equal(session.user.email, "fixture@example.invalid");
});

test("server access rejects truthy auth errors and sessions without application identity", async () => {
  for (const session of [{ message: PRIVATE }, { user: { role: "admin" } }]) {
    const f = fixture({ session });
    await assert.rejects(() => f.execute("app/dashboard/admin/adminAccess.ts").requireAdminAccess(), /redirect:\/login/);
    assert.deepEqual(f.calls.rights, []);
    assert.deepEqual(f.calls.business, []);
    assert.deepEqual(f.calls.logs, []);
  }
});

test("private business-load errors are not returned by prompt/advisor handlers", async () => {
  const f = fixture({ businessError: true });
  for (const path of ["prompt-library", "project-advisor"]) {
    const response = await f.execute(`app/api/admin/${path}/route.ts`).GET(f.request());
    assert.equal(response.status, 500);
    assert.doesNotMatch(await response.text(), new RegExp(PRIVATE));
  }
});
