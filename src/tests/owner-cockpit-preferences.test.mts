import { test } from "node:test";
import assert from "node:assert/strict";
import { available, normalizePreferences } from "../features/owner-dashboard/ownerCockpit.types.ts";
import { buildDeterministicSuggestions } from "../features/owner-dashboard/buildDeterministicSuggestions.ts";

test("les choix invalides ne peuvent pas retirer le patrimoine ni dupliquer les blocs", () => {
  const prefs = normalizePreferences({
    order: ["tools", "tools", "bogus", "__proto__"], mode: "constructor",
    hidden: ["portfolio", "tools", "tools", "constructor"], housing: "2",
  }, "autonomous", ["1"]);
  assert.equal(prefs.mode, "standard");
  assert.equal(prefs.housing, "");
  assert.deepEqual(prefs.hidden, ["tools"]);
  assert.equal(prefs.order[0], "tools");
  assert.deepEqual([...prefs.order].sort(), available("expert").sort());
  assert.deepEqual(available("simple"), ["portfolio"]);
  assert.ok(!available("standard").includes("comparison"));
});

test("l’ordre initial privilégie les échanges en délégation et conserve le filtre autorisé", () => {
  const prefs = normalizePreferences({ housing: "1" }, "full_delegation", ["1"]);
  assert.deepEqual(prefs.order.slice(0, 2), ["calendar", "portfolio"]);
  assert.equal(prefs.housing, "1");
  assert.equal(new Set(prefs.order).size, prefs.order.length);
  assert.equal(normalizePreferences(null, "supported", []).order[0], "calendar");
});

test("le copilote justifie les priorités avec les seules observations fournies", () => {
  const empty = { drafts: 0, arrivals: 0, missions: 0, management: "unknown" } as const;
  assert.deepEqual(buildDeterministicSuggestions(empty), []);
  const hints = buildDeterministicSuggestions({ ...empty, missions: 2, management: "full_delegation" });
  assert.equal(hints.length, 1);
  assert.match(hints[0].text, /2 .*partenaire/);
  assert.equal(hints[0].href, "/dashboard/owner/missions/overview");
});
