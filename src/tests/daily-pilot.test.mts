import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { parseMasterPlan } from "../app/dashboard/admin/(product-tech)/developpement/masterPlan.ts";
import { buildDailyPilot, suggestDailyTool, DAILY_BRIEF_CATEGORIES } from "../app/dashboard/admin/(product-tech)/developpement/dailyPilotModel.ts";

const now = "2026-12-06T08:00:00Z";
const markdown = readFileSync(new URL("../../docs/master-plan-planetls.md", import.meta.url), "utf8");
const plan = parseMasterPlan(markdown, now, new Date(now));

test("le quotidien utilise le registre valide sans modifier son ordre ni inventer de missions", () => {
  const before = plan.registryItems.map(item => item.id);
  const daily = buildDailyPilot(plan, [], now);
  assert.equal(daily.valid, true);
  assert.ok(daily.priorities.length > 0);
  assert.ok(daily.priorities.length <= 6);
  assert.ok(daily.priorities.every(item => plan.registryItems.includes(item) && !["COMPLETED", "DEFERRED"].includes(item.status)));
  assert.deepEqual(daily.priorities.map(item => item.priority), [...daily.priorities.map(item => item.priority)].sort());
  assert.deepEqual(plan.registryItems.map(item => item.id), before);
  assert.deepEqual(daily.inProgress, daily.inProgress.filter(item => item.status === "IN_PROGRESS"));
  assert.equal(daily.inProgress.length, plan.registryItems.filter(item => item.status === "IN_PROGRESS").length);
});

test("un registre invalide ou ancien ne produit aucune priorité de remplacement", () => {
  for (const diagnostics of [{ ...plan.diagnostics, errors: ["invalide"] }, { ...plan.diagnostics, source: "legacy" as const }]) {
    const daily = buildDailyPilot({ ...plan, diagnostics }, [], now);
    assert.equal(daily.valid, false);
    assert.deepEqual(daily.priorities, []);
    assert.deepEqual(daily.blockers, []);
    assert.deepEqual(daily.inProgress, []);
  }
});

test("le bilan de veille respecte Europe/Paris y compris autour de minuit", () => {
  const commits = ["2026-12-04T23:30:00Z", "2026-12-05T23:30:00Z", "date-invalide"].map((date, index) => ({ sha: String(index), shortSha: String(index), date, author: "Test", subject: "Synthétique" }));
  const daily = buildDailyPilot(plan, commits, now);
  assert.equal(daily.yesterday, "2026-12-05");
  assert.deepEqual(daily.yesterdayCommits.map(commit => commit.sha), ["0"]);
});

test("les outils sont des suggestions et couvrent les quatre usages", () => {
  const item = plan.registryItems[0];
  assert.equal(suggestDailyTool({ ...item, priority: "P0" }).tool, "Codex");
  const base = { ...item, priority: "P2" as const, domain: "Produit", title: "Travail ciblé" };
  assert.equal(suggestDailyTool({ ...base, type: "decision" }).tool, "ChatGPT");
  assert.equal(suggestDailyTool({ ...base, type: "documentation" }).tool, "Ollama");
  assert.equal(suggestDailyTool({ ...base, type: "feature", title: "Correction responsive de l’interface", summary: "Ajustement visuel local" }).tool, "Cline");
  assert.equal(suggestDailyTool({ ...base, type: "feature", summary: "Logique métier complexe" }).tool, "Codex");
});

test("configurations et checklist viennent du document unique ; le brief reste sans actualités", () => {
  const daily = buildDailyPilot(plan, [], now);
  assert.equal(DAILY_BRIEF_CATEGORIES.length, 5);
  assert.equal(daily.configurationRows.length, 13);
  assert.ok(daily.configurationRows.every(row => row.length === 8));
  assert.ok(daily.launchChecklist.some(item => item.text.includes("master")));
  assert.ok(daily.launchChecklist.some(item => item.checked));
  const empty = buildDailyPilot({ ...plan, sections: [] }, [], now);
  assert.deepEqual(empty.configurationRows, []);
  assert.deepEqual(empty.launchChecklist, []);
});
