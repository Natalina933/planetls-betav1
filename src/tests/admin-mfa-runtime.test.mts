import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";
import type * as Runtime from "../server/auth/adminMfaRuntime";
import type { createAdminMfaAuthorizer } from "../server/auth/adminMfa";

const compile = (name: string) => ts.transpileModule(
  readFileSync(new URL(`../server/auth/${name}.ts`, import.meta.url), "utf8"),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
).outputText;
const runtimeCode = compile("adminMfaRuntime");
const policyCode = compile("adminMfaPolicy");
const url = "http://127.0.0.1:54321";

function fixture(overrides: Record<string, string | undefined> = {}) {
  const env = {
    PLANETLS_ADMIN_MFA: "local-pilot", NODE_ENV: "development",
    PLANETLS_DEV_LAUNCHER: "approved-loopback", PLANETLS_DEV_MODE: "local",
    NEXT_PUBLIC_SUPABASE_URL: url, PLANETLS_DEV_TARGET: url, SUPABASE_URL: url,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: "synthetic-anon", SUPABASE_SERVICE_ROLE_KEY: "synthetic-service",
    ...overrides,
  };
  const policy = {};
  new Function("require", "exports", "process", policyCode)(() => ({}), policy, { env });
  const calls = { clients: 0, fetches: 0 };
  let fetcher!: typeof fetch;
  const exports = {} as typeof Runtime;
  new Function("require", "exports", "process", "fetch", runtimeCode)((name: string) => {
    if (name === "server-only") return {};
    if (name === "./adminMfaPolicy") return policy;
    if (name === "@supabase/supabase-js") return { createClient: (
      _url: string, _key: string, options: { global: { fetch: typeof fetch } },
    ) => { calls.clients++; fetcher = options.global.fetch; return {}; } };
    if (name === "@/app/api/_shared/untypedSupabase") return { asLooseSupabaseClient: (db: unknown) => db };
    if (name === "./principalRights") return {};
    if (name === "./adminMfa") return {
      createSupabaseMfaVerifier: () => ({}),
      createAdminMfaAuthorizer: (_deps: Parameters<typeof createAdminMfaAuthorizer>[0]) => ({}),
    };
    throw new Error(`Import inattendu : ${name}`);
  }, exports, { env }, async (_input: unknown, init: RequestInit) => {
    calls.fetches++;
    assert.equal(init.redirect, "error");
    assert.ok(init.signal instanceof AbortSignal);
    return new Response(null, { status: 204 });
  });
  return { calls, start: exports.getAdminMfaRuntime, fetch: (...args: Parameters<typeof fetch>) => fetcher(...args) };
}

test("Le runtime MFA refuse les configurations interdites avant toute création de client", () => {
  const cases: Record<string, string | undefined>[] = [
    { PLANETLS_ADMIN_MFA_REQUIRED: "TRUE" },
    { PLANETLS_ADMIN_MFA_REQUIRED: "" },
    { PLANETLS_ADMIN_MFA: undefined, PLANETLS_ADMIN_MFA_REQUIRED: "true" },
    { PLANETLS_ADMIN_MFA: "staging" },
    { NODE_ENV: "production" },
    { VERCEL: "1" },
    { PLANETLS_DEV_LAUNCHER: undefined },
    { PLANETLS_DEV_MODE: "cloud" },
    { NEXT_PUBLIC_SUPABASE_URL: "https://synthetic.supabase.co" },
    { PLANETLS_DEV_TARGET: "https://synthetic.supabase.co" },
    { SUPABASE_URL: "https://synthetic.supabase.co" },
    { NEXT_PUBLIC_SUPABASE_ANON_KEY: undefined },
    { SUPABASE_SERVICE_ROLE_KEY: undefined },
  ];
  for (const config of cases) {
    const f = fixture(config);
    assert.throws(f.start, /Configuration MFA locale indisponible/, JSON.stringify(config));
    assert.deepEqual(f.calls, { clients: 0, fetches: 0 });
  }
});

test("Le pilote loopback reste disponible avec ou sans exigence MFA explicite", () => {
  for (const required of [undefined, "false", "true"]) {
    const f = fixture({ PLANETLS_ADMIN_MFA_REQUIRED: required });
    assert.ok(f.start());
    assert.equal(f.calls.clients, 1);
    assert.equal(f.calls.fetches, 0);
  }
  const f = fixture({ NEXT_PUBLIC_SUPABASE_URL: "http://localhost:54321",
    PLANETLS_DEV_TARGET: "http://localhost:54321", SUPABASE_URL: "http://localhost:54321" });
  assert.ok(f.start());
});

test("Le transport MFA interdit les destinations étrangères et les redirections", async () => {
  const f = fixture();
  f.start();
  for (const target of ["https://synthetic.supabase.co/auth/v1", "http://127.0.0.1:54322/auth/v1",
    "http://localhost:54321/auth/v1"]) {
    assert.throws(() => f.fetch(target), /Destination MFA refusée/);
    assert.throws(() => f.fetch(new Request(target)), /Destination MFA refusée/);
  }
  assert.equal(f.calls.fetches, 0);
  await f.fetch(`${url}/auth/v1`, { redirect: "follow" });
  assert.equal(f.calls.fetches, 1);
});
