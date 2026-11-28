import assert from "node:assert/strict";
import test from "node:test";
import { mergeEnv, personas, setup } from "../../scripts/setup-local-dev.mjs";
import { assertLocalSupabaseUrl } from "../../scripts/local-supabase-env.mjs";

test("refus des cibles distantes, ports inattendus, chemins et redirections potentielles", () => {
  assert.doesNotThrow(() => assertLocalSupabaseUrl("http://127.0.0.1:54321"));
  for (const url of ["https://example.supabase.co", "http://127.0.0.1:54322", "http://127.0.0.1:54321/other", "http://user:password@127.0.0.1:54321", "http://127.0.0.1:54321?target=remote"]) {
    assert.throws(() => assertLocalSupabaseUrl(url));
  }
});

test("initialisation interdite en production avant toute lecture ou écriture", async () => {
  const before = process.env.NODE_ENV;
  try {
    process.env.NODE_ENV = "production";
    await assert.rejects(setup(), /interdite en production/);
  } finally {
    if (before === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = before;
  }
});

test("configuration locale : préserver les autres variables et ne pas dupliquer les clés", () => {
  const source = '# configuration\r\nOTHER="été"\r\nPLS_LOCAL_OWNER_EMAIL=old\r\n';
  const values = { PLS_LOCAL_OWNER_EMAIL: "owner@planetls.test", PLS_LOCAL_OWNER_PASSWORD: "fixture-only" };
  const merged = mergeEnv(source, values);
  assert.ok(merged.includes('OTHER="été"'));
  assert.equal(mergeEnv(merged, values), merged);
  assert.equal(merged.match(/^PLS_LOCAL_OWNER_EMAIL=/gm)?.length, 1);
});

test("quatre identités de test distinctes et catégories canoniques", () => {
  assert.equal(new Set(personas.map((p) => p.email)).size, 4);
  assert.deepEqual(personas.map((p) => [p.role, p.category]), [
    ["owner", "proprietaire"], ["concierge", "concierge"], ["provider", "artisan"], ["admin", "admin"],
  ]);
});
