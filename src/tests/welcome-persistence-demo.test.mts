import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import ts from "typescript";
import * as demo from "../app/dashboard/concierge/welcome/demoModel.ts";
import type * as Pg from "../server/welcome/postgres.ts";
import type * as Access from "../server/welcome/demoAccess.ts";

function load<T>(file: string): T {
  const url = new URL(file, import.meta.url);
  const requireModule = createRequire(url);
  const exported = {} as T;
  const code = ts.transpileModule(readFileSync(url, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;
  new Function("require", "exports", code)((name: string) => {
    if (name === "server-only") return {};
    if (name === "./service.ts") return load("../server/welcome/service.ts");
    return requireModule(name);
  }, exported);
  return exported;
}

const pg = load<typeof Pg>("../server/welcome/postgres.ts");
const { welcomeDemoAllowed } = load<typeof Access>("../server/welcome/demoAccess.ts");

function connection(failCommit?: string, failRollback = false) {
  const calls: { sql: string; values: readonly unknown[] }[] = [];
  const releases: boolean[] = [];
  const repository = pg.createWelcomePostgresRepository(async () => ({
    async query<Row>(sql: string, values: readonly unknown[] = []) {
      calls.push({ sql, values });
      if (sql === "COMMIT" && failCommit) throw Object.assign(new Error("Échec du commit"), { code: failCommit });
      if (sql === "ROLLBACK" && failRollback) throw new Error("Échec du rollback");
      return { rows: (sql.includes("count(*)") ? [{ total: 1 }] : []) as Row[] };
    },
    release(discard) { releases.push(discard); },
  }));
  return { calls, releases, repository };
}

test("l’autorité, le compte et les lectures restent sur la même transaction paramétrée", async () => {
  const { calls, releases, repository } = connection();
  await repository.transaction(async tx => {
    assert.equal(await tx.readAuthority("profil", 7), null);
    assert.deepEqual(await tx.listBooksForTenant("profil"), []);
    assert.equal(await tx.countNonArchivedBooks("profil"), 1);
    assert.equal(await tx.readPublishedByDigest("digest"), null);
  });
  assert.equal(calls[0].sql, "BEGIN ISOLATION LEVEL SERIALIZABLE");
  assert.match(calls[1].sql, /a\.housing_id = \$2 and a\.revoked_at is null/);
  assert.match(calls[1].sql, /so\.signer_profile_id = a\.owner_profile_id/);
  assert.match(calls[1].sql, /sn\.signer_profile_id = p\.id/);
  assert.match(calls[1].sql, /c\.housing_id = h\.id/);
  assert.deepEqual(calls[1].values, ["profil", 7]);
  assert.match(calls[2].sql, /b\.tenant_profile_id = \$1/);
  assert.match(calls[4].sql, /r\.version=b\.published_version/);
  assert.doesNotMatch(calls[4].sql, /private_revisions/);
  assert.equal(calls.at(-1)?.sql, "COMMIT");
  assert.deepEqual(releases, [false]);
});

test("conflit de commit et erreur du travail : rollback sans succès anticipé", async () => {
  const conflict = connection("40001");
  await assert.rejects(() => conflict.repository.transaction(tx => tx.countNonArchivedBooks("profil")), { code: "conflict" });
  assert.deepEqual(conflict.calls.slice(-2).map(call => call.sql), ["COMMIT", "ROLLBACK"]);
  const failure = connection(undefined, true);
  await assert.rejects(() => failure.repository.transaction(async () => { throw new Error("Échec du travail"); }), /travail/);
  assert.deepEqual(failure.calls.map(call => call.sql), ["BEGIN ISOLATION LEVEL SERIALIZABLE", "ROLLBACK"]);
  assert.deepEqual(failure.releases, [true]);
});

test("la démo refuse la production, les hôtes distants et un lanceur non approuvé", () => {
  const local = { NODE_ENV: "development", AUTH_URL: "http://127.0.0.1:3100",
    PLANETLS_DEV_LAUNCHER: "approved-loopback", NEXT_PUBLIC_PLANETLS_WELCOME_DEMO: "true" };
  const request = new Headers({ host: "127.0.0.1:3100" });
  assert.equal(welcomeDemoAllowed(request, local), true);
  for (const override of [{ NODE_ENV: "production" }, { VERCEL: "1" },
    { PLANETLS_DEV_LAUNCHER: undefined }, { NEXT_PUBLIC_PLANETLS_WELCOME_DEMO: "false" }]) {
    assert.equal(welcomeDemoAllowed(request, { ...local, ...override }), false);
  }
  for (const headers of [{ host: "preview.example.com" },
    { host: "127.0.0.1:3100", "x-forwarded-for": "192.0.2.1" },
    { host: "127.0.0.1:3100", "sec-fetch-site": "cross-site" }] as Record<string, string>[]) {
    assert.equal(welcomeDemoAllowed(new Headers(headers), local), false);
  }
});

test("scénarios synthétiques, filtres, brouillon et quota", () => {
  const sample = demo.loadDemoBooks("standard");
  assert.equal(demo.filterDemoBooks(sample, "sejour", "archived").length, 1);
  assert.equal(demo.filterDemoBooks(sample, "terrasses", "published").length, 1);
  assert.equal(demo.filterDemoBooks(sample, "sans résultat", "all").length, 0);
  assert.equal(demo.loadDemoBooks("depublie")[0].status, "unpublished");
  assert.deepEqual(demo.loadDemoBooks("vide"), []);
  assert.deepEqual(demo.loadDemoBooks("sans-logement"), []);
  assert.throws(() => demo.loadDemoBooks("erreur"));
  const draft = demo.makeDemoDraft("Bienvenue", "Welcome", "#123456", ["welcome"]);
  assert.ok(draft.success);
  assert.equal(demo.createDemoBook(sample, demo.demoHomes, 1, draft.data), null);
  assert.equal(demo.createDemoBook([], demo.demoHomes, 99, draft.data), null);
  const book = demo.createDemoBook([], demo.demoHomes, 1, draft.data);
  assert.equal(book?.status, "draft");
  assert.deepEqual(book?.draft.languages, ["fr", "en"]);
});
