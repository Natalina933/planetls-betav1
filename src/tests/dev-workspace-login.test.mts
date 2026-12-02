import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const local = "http://127.0.0.1:54321";
const require = createRequire(import.meta.url);
const { NextRequest, NextResponse } = require("next/server");

function compile(path: string) {
  return ts.transpileModule(readFileSync(new URL(path, import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true },
  }).outputText;
}

const routeSource = compile("../app/api/auth/dev-workspace-login/route.ts");
const helperSource = compile("../server/auth/devWorkspace.ts");
const authSource = compile("../server/auth/authOptions.ts");

function load(source: string, env: Record<string, string>, dependencies: Record<string, unknown>, logger: object = { error() {} }) {
  const exports: Record<string, unknown> = {};
  runInNewContext(source, {
    exports, process: { env }, console: logger, crypto: globalThis.crypto,
    require(name: string) {
      if (name === "node:async_hooks") return require(name);
      assert.ok(Object.hasOwn(dependencies, name), name);
      return dependencies[name];
    },
  });
  return exports;
}

test("Auth.js crée un identifiant par connexion, le conserve et révoque la même session à la déconnexion", async () => {
  const revoked: { principalId: string; appSessionId: string }[] = [];
  const { authOptions } = load(authSource, { PLANETLS_ADMIN_MFA: "local-pilot" }, {
    "next-auth": () => ({}),
    "next-auth/providers/credentials": (options: unknown) => options,
    "next-auth/providers/github": () => ({}),
    "next-auth/providers/google": () => ({}),
    "@supabase/supabase-js": { createClient: () => ({}) },
    "@/app/utils/roles": { resolveUserRole: (role: string) => role },
    "@/server/logging/authDebug": { logAuthDebug() {} },
    "./adminMfaRuntime": { getAdminMfaRuntime: () => ({ authorizer: {
      async revoke(identity: { principalId: string; appSessionId: string }) {
        revoked.push(identity);
        return { ok: true };
      },
    } }) },
  }) as { authOptions: {
    callbacks: { jwt(args: Record<string, unknown>): Promise<Record<string, unknown>> };
    events: { signOut(args: { token: Record<string, unknown> }): Promise<void> };
  } };
  const user = { id: "11111111-1111-4111-8111-111111111111", role: "admin" };
  const first = await authOptions.callbacks.jwt({ token: {}, user, account: { provider: "credentials" } });
  const second = await authOptions.callbacks.jwt({ token: {}, user, account: { provider: "credentials" } });
  assert.equal(typeof first.planetlsSessionId, "string");
  assert.notEqual(first.planetlsSessionId, second.planetlsSessionId);
  const refreshed = await authOptions.callbacks.jwt({ token: { ...first }, trigger: "update", session: { planetlsSessionId: "forged" } });
  assert.equal(refreshed.planetlsSessionId, first.planetlsSessionId);
  assert.equal(refreshed.planetlsSessionExpiresAt, first.planetlsSessionExpiresAt);
  await authOptions.events.signOut({ token: first });
  assert.equal(revoked.length, 1);
  assert.equal(revoked[0]?.principalId, user.id);
  assert.equal(revoked[0]?.appSessionId, first.planetlsSessionId);
});

function loadRoute(overrides: Record<string, string> = {}, lookupFails = false) {
  const env = {
    NODE_ENV: "development", WORKSPACE_QUICK_LOGIN_ENABLED: "true", AUTH_URL: "http://127.0.0.1:3100",
    NEXT_PUBLIC_SUPABASE_URL: local, SUPABASE_SERVICE_ROLE_KEY: "fixture-key",
    TARGET_EMAIL: "workspace@example.test", PLANETLS_DEV_MODE: "local", PLANETLS_DEV_LAUNCHER: "approved-loopback", PLANETLS_DEV_TARGET: local,
    ...Object.fromEntries(["owner", "concierge", "provider", "admin"].flatMap(role => [[`PLS_LOCAL_${role.toUpperCase()}_EMAIL`, role === "owner" ? "workspace+owner@example.test" : `${role}@example.test`], [`PLS_LOCAL_${role.toUpperCase()}_PASSWORD`, `fixture-${role}`]])), ...overrides,
  };
  const filters: [string, string][] = [];
  const clientCalls: string[] = [];
  const logs: unknown[][] = [];
  const log = (...args: unknown[]) => logs.push(args);
  const query = {
    select(field: string) { assert.equal(field, "email"); return this; },
    eq(field: string, value: string) { filters.push([field, value]); return this; },
    maybeSingle() {
      if (lookupFails) throw new Error("fixture-private-detail");
      return { data: { email: "workspace+owner@example.test" }, error: null };
    },
  };
  const handlers = load(routeSource, env, {
    "next/server": { NextRequest, NextResponse },
    "@/server/auth/devWorkspace": load(helperSource, env, {}),
    "@supabase/supabase-js": { createClient(url: string) {
      clientCalls.push(url);
      assert.equal(url, env.NEXT_PUBLIC_SUPABASE_URL);
      return { from(table: string) { assert.equal(table, "profiles"); return query; } };
    } },
  }, { log, info: log, warn: log, error: log, debug: log }) as Record<"GET" | "POST", (req: Request) => Promise<Response>>;
  return { handlers, filters, clientCalls, logs };
}

function request(method: "GET" | "POST", host = "127.0.0.1") {
  return new NextRequest(`http://${host}:3100/api/auth/dev-workspace-login`, {
    method, ...(method === "POST" ? { body: JSON.stringify({ workspace: "owner" }) } : {}),
  });
}

test("le sélecteur est fermé en production, en recette authentifiée et sur une cible distante", async () => {
  for (const [env, host] of [
    [{ NODE_ENV: "production" }, "127.0.0.1"],
    [{ NODE_ENV: "test" }, "127.0.0.1"],
    [{ VERCEL: "1" }, "127.0.0.1"],
    [{ PLANETLS_DEV_LAUNCHER: "" }, "127.0.0.1"],
    [{ NEXT_PUBLIC_SUPABASE_URL: "https://example.test" }, "127.0.0.1"],
    [{}, "example.test"],
  ] as const) {
    const { handlers, clientCalls } = loadRoute(env);
    for (const method of ["GET", "POST"] as const) {
      assert.equal((await handlers[method](request(method, host))).status, 404);
    }
    assert.deepEqual(clientCalls, []);
  }
});

test("le GET ne divulgue aucune valeur de connexion et ne crée pas de client Supabase", async () => {
  const { handlers, clientCalls, logs } = loadRoute();
  const response = await handlers.GET(request("GET"));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  const payload = await response.json();
  assert.equal(payload.enabled, true);
  assert.equal(payload.workspaces.length, 4);
  assert.ok(payload.workspaces.every((workspace: object) => Object.keys(workspace).sort().join(",") === "href,key,label"));
  assert.doesNotMatch(JSON.stringify(payload), /@example\.test|fixture-/);
  assert.deepEqual(clientCalls, []);
  assert.deepEqual(logs, []);
});

test("les incohérences de transport sont refusées avant la création du client", async () => {
  const { handlers, clientCalls } = loadRoute();
  const cases = [
    { host: "127.0.0.1:3101" },
    { origin: "https://example.test" },
    { "sec-fetch-site": "cross-site" },
    { forwarded: "proto=http" },
    { "x-forwarded-host": "localhost:3100" },
    { "x-forwarded-port": "3101" },
    { "x-forwarded-proto": "https" },
    { "x-forwarded-for": "192.0.2.1" },
    { "x-real-ip": "192.0.2.1" },
  ];
  for (const headers of cases) {
    for (const method of ["GET", "POST"] as const) {
      const req = request(method);
      req.headers.set("host", "127.0.0.1:3100");
      for (const [key, value] of Object.entries(headers)) req.headers.set(key, value);
      assert.equal((await handlers[method](req)).status, 404, `${method} ${Object.keys(headers).join(",")}`);
    }
  }
  assert.deepEqual(clientCalls, []);
});

test("les échecs de lecture ne divulguent pas les détails dans la réponse ni les journaux", async () => {
  const { handlers, logs } = loadRoute({}, true);
  const response = await handlers.POST(request("POST"));
  assert.equal(response.status, 503);
  assert.doesNotMatch(await response.text(), /fixture-private-detail/);
  assert.deepEqual(logs, []);
});

test("la sélection explicite lit un seul profil actif configuré", async () => {
  const { handlers, filters } = loadRoute();
  const response = await handlers.POST(request("POST"));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.deepEqual(Object.keys(await response.json()).sort(), ["email", "href", "label", "password", "workspace"]);
  assert.deepEqual(filters, [["role", "owner"], ["status", "active"], ["email", "workspace+owner@example.test"]]);
});

test("les quatre espaces préremplissent uniquement les mots de passe de test explicites", async () => {
  for (const workspace of ["owner", "concierge", "provider", "admin"]) {
    const { handlers } = loadRoute({ [`PLS_LOCAL_${workspace.toUpperCase()}_PASSWORD`]: `fixture-${workspace}` });
    const response = await handlers.POST(new NextRequest("http://127.0.0.1:3100/api/auth/dev-workspace-login", {
      method: "POST", body: JSON.stringify({ workspace }),
    }));
    assert.equal(response.status, 200);
    const payload = await response.json();
    assert.equal(payload.password === `fixture-${workspace}`, true);
    assert.equal(payload.workspace, workspace);
    assert.equal(payload.href, `/dashboard/${workspace}`);
  }
  const { handlers } = loadRoute({ ADMIN_PASSWORD: "never-use-real-admin-password" });
  assert.equal((await (await handlers.POST(request("POST"))).json()).password, "fixture-owner");
});

test("aucun repli sur le mot de passe commun et refus des origines étrangères", async () => {
  const { handlers } = loadRoute({ WORKSPACE_PASSWORD: "fixture-common" });
  assert.equal((await (await handlers.POST(request("POST"))).json()).password, "fixture-owner");
  const foreign = new NextRequest("http://127.0.0.1:3100/api/auth/dev-workspace-login", {
    method: "POST", headers: { origin: "https://example.test" }, body: JSON.stringify({ workspace: "owner" }),
  });
  assert.equal((await handlers.POST(foreign)).status, 404);
  const internalAlias = new NextRequest("http://localhost:3100/api/auth/dev-workspace-login", {
    method: "POST", headers: {
      host: "127.0.0.1:3100", origin: "http://127.0.0.1:3100", "sec-fetch-site": "same-origin",
      "x-forwarded-host": "127.0.0.1:3100", "x-forwarded-port": "3100",
      "x-forwarded-proto": "http", "x-forwarded-for": "127.0.0.1",
    },
    body: JSON.stringify({ workspace: "owner" }),
  });
  assert.equal((await handlers.POST(internalAlias)).status, 200);
});

test("NextAuth refuse les identifiants rejetés et conserve la connexion Supabase standard", async () => {
  for (const outcome of ["refus", "erreur", "succès"]) {
    const client = {
      auth: { signInWithPassword() {
        if (outcome === "erreur") throw new Error("Transport indisponible");
        return outcome === "succès"
          ? { data: { user: { id: "profile-id" } }, error: null }
          : { data: { user: null }, error: new Error("Identifiants refusés") };
      } },
      from(table: string) {
        assert.equal(outcome, "succès");
        assert.equal(table, "profiles");
        return { select: () => ({ eq: () => ({ single: () => ({
          data: { id: "profile-id", email: "workspace+owner@example.test", role: "owner", status: "active" },
          error: null,
        }) }) }) };
      },
    };
    const config = load(authSource, { WORKSPACE_QUICK_LOGIN_ENABLED: "true", NEXT_PUBLIC_SUPABASE_URL: local, NEXT_PUBLIC_SUPABASE_ANON_KEY: "fixture-anon" }, {
      "next-auth": () => ({}),
      "next-auth/providers/credentials": (options: unknown) => options,
      "next-auth/providers/github": () => ({}),
      "next-auth/providers/google": () => ({}),
      "@supabase/supabase-js": { createClient: () => client },
      "@/app/utils/roles": { resolveUserRole: (role: string) => role },
      "@/server/logging/authDebug": { logAuthDebug() {} },
    }).authOptions as { providers: [{ authorize: (input: unknown) => Promise<{ id: string } | null> }] };
    const result = await config.providers[0].authorize({ email: "workspace+owner@example.test", password: "fixture-only" });
    assert.equal(result?.id ?? null, outcome === "succès" ? "profile-id" : null);
  }
});

test("NextAuth isole quatre connexions concurrentes avec la clé anon et respecte un refus RLS", async () => {
  let anonClients = 0;
  let denyProfile = false;
  const config = load(authSource, { NEXT_PUBLIC_SUPABASE_URL: local, NEXT_PUBLIC_SUPABASE_ANON_KEY: "fixture-anon", SUPABASE_SERVICE_ROLE_KEY: "fixture-service" }, {
    "next-auth": () => ({}),
    "next-auth/providers/credentials": (options: unknown) => options,
    "next-auth/providers/github": () => ({}), "next-auth/providers/google": () => ({}),
    "@supabase/supabase-js": { createClient(_url: string, key: string, options?: { auth: { persistSession: boolean; autoRefreshToken: boolean } }) {
      if (key === "fixture-anon") {
        anonClients++;
        assert.equal(options?.auth.persistSession, false);
        assert.equal(options?.auth.autoRefreshToken, false);
      }
      let role = "";
      return {
        auth: { async signInWithPassword(input: { email: string }) {
          assert.equal(key, "fixture-anon");
          role = input.email.split("@")[0];
          await new Promise((resolve) => setImmediate(resolve));
          return { data: { user: { id: `id-${role}` } }, error: null };
        } },
        from() { return { select(columns: string) {
          assert.equal(columns.includes("*"), false);
          assert.equal(columns.split(",").includes("password"), false);
          return { eq(_field: string, id: string) { return { single() {
          assert.equal(id, `id-${role}`);
          return denyProfile ? { data: null, error: { code: "42501" } } : {
            data: { id, email: `${role}@example.test`, role, status: "active" }, error: null,
          };
        } }; } }; } }; },
      };
    } },
    "@/app/utils/roles": { resolveUserRole: (role: string) => role },
    "@/server/logging/authDebug": { logAuthDebug() {} },
  }).authOptions as { providers: [{ authorize: (input: unknown) => Promise<{ id: string } | null> }] };
  const roles = ["owner", "concierge", "provider", "admin"];
  const results = await Promise.all(roles.map((role) => config.providers[0].authorize({ email: `${role}@example.test`, password: "fixture-only" })));
  assert.deepEqual(results.map((result) => result?.id), roles.map((role) => `id-${role}`));
  assert.equal(anonClients, 4);
  denyProfile = true;
  assert.equal(await config.providers[0].authorize({ email: "owner@example.test", password: "fixture-only" }), null);
  assert.equal(anonClients, 5);
});

 test("GET sans secrets, diagnostic explicite et sélection Cloud isolée", async () => {
 const url = "https://fixture.supabase.co";
 for (const mode of ["local", "cloud"]) {
 const {handlers} = loadRoute({PLANETLS_DEV_MODE: mode, NEXT_PUBLIC_SUPABASE_URL: mode === "local" ? local : url, PLANETLS_DEV_TARGET: mode === "local" ? local : url});
 const payload = await (await handlers.GET(request("GET"))).json();
 assert.equal(payload.workspaces.length, 4);
 assert.equal(JSON.stringify(payload).includes("fixture-owner"), false);
 if(mode === "cloud") { assert.match(payload.diagnostic, /PLS_STAGING_OWNER_EMAIL/); assert.equal((await handlers.POST(request("POST"))).status, 503); }
 }
 const {handlers} = loadRoute({PLS_LOCAL_OWNER_PASSWORD: ""});
 assert.match((await (await handlers.POST(request("POST"))).json()).error, /PLS_LOCAL_OWNER_PASSWORD/);
 });

test("staging autorisé : quatre mots de passe distincts sans repli local", async () => {
  const url = "https://fixture.supabase.co";
  const credentials = Object.fromEntries(["owner", "concierge", "provider", "admin"].flatMap((role) => [
    [`PLS_STAGING_${role.toUpperCase()}_EMAIL`, `${role}@example.test`],
    [`PLS_STAGING_${role.toUpperCase()}_PASSWORD`, `staging-fixture-${role}`],
  ]));
  const { handlers } = loadRoute({ ...credentials, PLANETLS_DEV_MODE: "cloud", NEXT_PUBLIC_SUPABASE_URL: url, PLANETLS_DEV_TARGET: url });
  for (const workspace of ["owner", "concierge", "provider", "admin"]) {
    const response = await handlers.POST(new NextRequest("http://127.0.0.1:3100/api/auth/dev-workspace-login", { method: "POST", body: JSON.stringify({ workspace }) }));
    assert.equal(response.status, 200);
    assert.equal((await response.json()).password === `staging-fixture-${workspace}`, true);
  }
});
