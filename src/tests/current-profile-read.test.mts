import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const source = ts.transpileModule(readFileSync(new URL("../server/profiles/currentProfile.ts", import.meta.url), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText;

function fixture(results: Array<{ data: unknown; error: unknown }>) {
  const exports: Record<string, unknown> = {};
  const reads: Array<{ columns: string; userId?: string }> = [];
  runInNewContext(source, { exports, require(name: string) {
    assert.equal(name, "@/app/lib/dbServer");
    return { db: { from(table: string) {
      assert.equal(table, "profiles");
      const read = { columns: "", userId: undefined as string | undefined };
      reads.push(read);
      const query = {
        select(columns: string) { read.columns = columns; return this; },
        eq(field: string, id: string) { assert.equal(field, "id"); read.userId = id; return this; },
        maybeSingle() { const result = results[reads.length - 1]; return Object.assign(Promise.resolve(result), { overrideTypes: () => Promise.resolve(result) }); },
      };
      return query;
    } } };
  } });
  return { reads, fetch: exports.fetchCurrentProfile as (id: string) => Promise<{ data: Record<string, unknown> | null; error: unknown }> };
}

test("profil courant : projection explicite, seul identifiant autorisé, schéma moderne préservé", async () => {
  const f = fixture([{ data: { id: "own", service_mode: "both" }, error: null }]);
  assert.equal((await f.fetch("own")).data?.service_mode, "both");
  assert.equal(f.reads.length, 1);
  assert.equal(f.reads[0].userId, "own");
  assert.equal(f.reads[0].columns.includes("password"), false);
});

test("profil courant : compatibilité de la seule colonne nullable absente, même identité", async () => {
  const f = fixture([{ data: null, error: { code: "42703", message: "column profiles.service_mode does not exist" } }, { data: { id: "own" }, error: null }]);
  const result = await f.fetch("own");
  assert.equal(result.data?.service_mode, null);
  assert.equal(result.data?.id, "own");
  assert.deepEqual(f.reads.map((read) => read.userId), ["own", "own"]);
  assert.equal(f.reads[1].columns.includes("service_mode"), false);
  assert.equal(f.reads[1].columns.includes("password"), false);
});

test("profil courant : aucun repli sur un refus RLS, une autre colonne, ou un profil absent", async () => {
  for (const result of [
    { data: null, error: { code: "42501", message: "permission denied" } },
    { data: null, error: { code: "42703", message: "column profiles.role does not exist" } },
    { data: null, error: { code: "PGRST116", message: "no rows" } },
    { data: null, error: null },
  ]) {
    const f = fixture([result]);
    assert.equal((await f.fetch("own")).data, null);
    assert.equal(f.reads.length, 1);
  }
});

test("profil courant : l'échec de la deuxième lecture reste un échec", async () => {
  const denial = { code: "42501", message: "permission denied" };
  const f = fixture([{ data: null, error: { code: "42703", message: "column profiles.service_mode does not exist" } }, { data: null, error: denial }]);
  const result = await f.fetch("own");
  assert.equal(result.data, null);
  assert.equal(result.error, denial);
});
