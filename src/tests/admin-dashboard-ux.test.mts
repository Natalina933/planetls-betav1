import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

const code = ts.transpileModule(readFileSync(new URL("../app/dashboard/admin/page.tsx", import.meta.url), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
}).outputText;

function fixture(denied: boolean) {
  const calls: string[] = [];
  const data = { source: "fixture-only" };
  const exports: { default?: () => Promise<{ props: unknown }> } = {};
  new Function("require", "exports", code)((name: string) => {
    if (name.includes("jsx-runtime")) return { jsx: (_type: unknown, props: unknown) => ({ props }) };
    if (name === "./adminAccess") return { requireAdminAccess: async () => { calls.push("guard"); if (denied) throw new Error("REFUS"); } };
    if (name.endsWith("dailyPilotSources")) return { loadDailyPilotData: async () => { calls.push("read-local-sources"); return data; } };
    if (name === "./AdminWorkspace") return { AdminWorkspace: "workspace" };
    throw new Error("Unexpected dependency");
  }, exports);
  return { calls, data, page: exports.default! };
}

test("l'accueil Administration refuse avant toute lecture de pilotage", async () => {
  const app = fixture(true);
  await assert.rejects(app.page(), /REFUS/);
  assert.deepEqual(app.calls, ["guard"]);
});

test("l'accueil autorisé transmet les sources de lecture après le garde existant", async () => {
  const app = fixture(false);
  const result = await app.page();
  assert.deepEqual(app.calls, ["guard", "read-local-sources"]);
  assert.deepEqual(result.props, app.data);
});
