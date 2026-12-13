import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { parseMasterPlan, type DevelopmentRegistryItem } from "../app/dashboard/admin/(product-tech)/developpement/masterPlan.ts";
import { closureIssues, newTaskGovernance, dependencyIssues, duplicateSuggestions, recommendPriority, type TaskGovernance } from "../app/dashboard/admin/(product-tech)/developpement/taskGovernance.ts";
import { buildDailyPilot, suggestDailyTool } from "../app/dashboard/admin/(product-tech)/developpement/dailyPilotModel.ts";
import { assignmentConflicts, transitionTask, prepareCarryOver, type WorkDay } from "../app/dashboard/admin/(product-tech)/developpement/dailyPlanning.ts";

const now = "2026-12-12T10:00:00Z";
const markdown = readFileSync(new URL("../../docs/master-plan-planetls.md", import.meta.url), "utf8");
const plan = parseMasterPlan(markdown, now, new Date(now));
const item = (id: string) => ({ ...plan.registryItems[0], id, trackingId: id, title: id, summary: "Périmètre borné", domain: "Produit", type: "feature" as const, priority: "P2" as const, status: "READY" as const, dependencies: [] as string[], blocker: null, governance: undefined as TaskGovernance | undefined });
const qualified = (): TaskGovernance => ({ ...newTaskGovernance(), state: "acceptance_validated", objectiveReached: true, reason: "Objectif recetté sur le périmètre défini", verifiedAt: now, requiredEvidence: ["unit", "human"], evidence: ["unit", "human"].map(kind => ({ kind: kind as "unit" | "human", result: "pass", reference: "Résultat observé", at: now, by: "Nat" })) });
const view = (items: DevelopmentRegistryItem[]) => ({ ...plan, registryItems: items });

test("conception, implémentation, tests et recette ne deviennent jamais une clôture implicite", () => {
  for (const state of ["design", "business_validated", "implemented", "tested"] as const) {
    assert.ok(closureIssues({ ...qualified(), state }).includes("Recette non validée."));
    assert.equal(buildDailyPilot(view([{ ...item("a"), governance: { ...qualified(), state } }]), [], now).closed.length, 0);
  }
  assert.equal(buildDailyPilot(view([{ ...item("a"), governance: { ...qualified(), state: "closed" } }]), [], now).closed.length, 1);
  const historical = { ...item("historique"), status: "COMPLETED" as const };
  assert.equal(buildDailyPilot({ ...plan, registryItems: [historical] }, [], now).qualifications[0].state, "to_verify");
});

test("prérequis P0, sécurité, migration et dépendance bloquée exclus des recommandations", () => {
  const a = { ...item("a"), dependencies: ["b"] };
  const b = { ...item("b"), priority: "P0" as const, status: "BLOCKED" as const, blocker: "Validation RLS requise" };
  assert.match(dependencyIssues(a, [a, b]).join(" "), /Validation RLS/);
  assert.deepEqual(buildDailyPilot(view([a, b]), [], now).priorities, []);
  const gated = { ...item("gated"), governance: { ...newTaskGovernance(), gates: [{ kind: "migration" as const, title: "Base existante", resolved: false }, { kind: "security" as const, title: "RLS", resolved: false }] } };
  assert.equal(buildDailyPilot(view([gated]), [], now).priorities.length, 0);
  assert.match(dependencyIssues(a, [a]).join(" "), /inconnue/);
  assert.match(dependencyIssues(a, [a, { ...b, dependencies: ["a"] }]).join(" "), /Cycle/);
});

test("une dépendance historiquement terminée reste à vérifier ; clôture qualifiée lève le blocage", () => {
  const a = { ...item("a"), dependencies: ["b"] };
  const b = { ...item("b"), status: "COMPLETED" as const };
  assert.match(dependencyIssues(a, [a, b]).join(" "), /historique/);
  assert.deepEqual(dependencyIssues(a, [a, { ...b, governance: { ...qualified(), state: "closed" } }]), []);
});

test("doublons sur demande nouvelle, titres proches et décisions humaines conservées sans mutation", () => {
  const candidate = { ...item("new"), title: "Corriger le responsive du tableau logements" };
  const other = { ...item("existing"), title: candidate.title };
  const before = structuredClone(other);
  assert.equal(duplicateSuggestions(candidate, [other])[0].disposition, "merge");
  assert.equal(duplicateSuggestions({ ...candidate, title: "Améliorer le responsive du tableau logements" }, [other])[0].disposition, "verify");
  assert.deepEqual(duplicateSuggestions({ ...candidate, title: "Exporter les archives privées" }, [other]), []);
  assert.deepEqual(other, before);
  const distinct = { ...candidate, governance: { ...newTaskGovernance(), relations: [{ targetId: other.id, disposition: "distinct" as const, reason: "Livrable enfant distinct", confirmedBy: "Nat" }] } };
  assert.equal(duplicateSuggestions(distinct, [other])[0].disposition, "distinct");
});

test("tâche déjà couverte retirée des priorités seulement après confirmation humaine", () => {
  const covered = { ...item("a"), governance: { ...newTaskGovernance(), relations: [{ targetId: "b", disposition: "covered" as const, reason: "Même objectif" }] } as TaskGovernance };
  assert.equal(buildDailyPilot(view([covered, item("b")]), [], now).priorities.length, 2);
  covered.governance.relations[0] = { ...covered.governance.relations[0], confirmedBy: "Nat" };
  assert.deepEqual(buildDailyPilot(view([covered, item("b")]), [], now).priorities.map(item => item.id), ["b"]);
});

test("outil suffisant sans quota : sécurité prioritaire sur documentation, arbitrage et visuel", () => {
  assert.equal(suggestDailyTool({ ...item("a"), title: "Migration PostgreSQL", type: "documentation" }).tool, "Codex");
  assert.equal(suggestDailyTool({ ...item("a"), type: "documentation" }).tool, "Ollama");
  assert.equal(suggestDailyTool({ ...item("a"), type: "decision" }).tool, "ChatGPT");
  assert.equal(suggestDailyTool({ ...item("a"), title: "Responsive local de l’interface" }).tool, "Cline");
  assert.equal(suggestDailyTool({ ...item("a"), title: "Refactor sensible" }).tool, "Codex");
  assert.equal(suggestDailyTool({ ...item("a"), title: "Finaliser les devis", domain: "Interface commerciale" }).tool, "Codex");
});

test("conflit IA sur fonctionnalité commune même avec fichiers disjoints ; indépendance permise", () => {
  const entry = { taskId: "a", feature: "workflow", status: "in_progress" as const, actor: "Codex" as const, scopes: [{ kind: "file" as const, path: "src/a.ts" }], assignments: [], tests: [], commits: [], notes: [] };
  const day: WorkDay = { date: "2026-12-12", timeZone: "Europe/Paris", entries: [entry], carryHistory: [], summary: null };
  const candidate = { ...entry, taskId: "b", actor: "Cline" as const, scopes: [{ kind: "file" as const, path: "src/b.ts" }] };
  assert.deepEqual(assignmentConflicts(day, candidate), ["a"]);
  assert.deepEqual(assignmentConflicts(day, { ...candidate, feature: "independent" }), []);
});

test("clôture refusée sans preuves, objectif, motif, date ou avec action critique ouverte", () => {
  const governance = qualified();
  assert.deepEqual(closureIssues(governance), []);
  for (const invalid of [{ ...governance, evidence: [] }, { ...governance, requiredEvidence: [] }, { ...governance, objectiveReached: false }, { ...governance, verifiedAt: undefined }, { ...governance, reason: "" }, { ...governance, criticalActions: [{ id: "P0", resolved: false }] }]) assert.ok(closureIssues(invalid).length);
  assert.ok(closureIssues({ ...governance, evidence: [...governance.evidence, { ...governance.evidence[0], at: "2026-12-12T11:00:00Z", result: "fail" }] }).length);
  assert.ok(closureIssues({ ...governance, evidence: [...governance.evidence, { ...governance.evidence[0], result: "fail" }] }).length);
  const day: WorkDay = { date: "2026-12-12", timeZone: "Europe/Paris", entries: [{ taskId: "a", status: "review", actor: "Nat", scopes: [], assignments: [], tests: [], commits: [], notes: [] }], carryHistory: [], summary: null };
  assert.throws(() => transitionTask(day, "a", "completed"), /Clôture refusée/);
  day.entries[0].governance = governance;
  assert.equal(transitionTask(day, "a", "completed").entries[0].governance?.state, "closed");
  const carried = prepareCarryOver(day, { weekdays: [0, 1, 2, 3, 4, 5, 6], includedDates: [], excludedDates: [] }).entries[0].governance!;
  assert.deepEqual(carried.requiredEvidence, governance.requiredEvidence);
  assert.deepEqual(carried.evidence, []);
  assert.equal(carried.state, "to_verify");
  assert.equal(carried.verifiedAt, undefined);
  assert.ok(closureIssues(carried).length);
});

test("recommandation de priorité explicable sans modifier la priorité officielle", () => {
  const task = { ...item("a"), governance: { ...newTaskGovernance(), factors: { security: true, betaBlocker: false, userImpact: 2, regressionRisk: 3, businessValue: 3, complexity: 2, urgency: false } } };
  assert.equal(recommendPriority(task).priority, "P0");
  assert.equal(task.priority, "P2");
  assert.match(recommendPriority(item("a")).reason, /à vérifier/);
});

test("le parseur conserve la qualification facultative et refuse une clôture incohérente du registre", () => {
  const parse = (items: DevelopmentRegistryItem[]) => parseMasterPlan(`# Plan\n\n## Registre structuré du développement\n\n\`\`\`json\n${JSON.stringify({ version: 1, items })}\n\`\`\``, now, new Date(now));
  const closed: DevelopmentRegistryItem = { ...item("closed"), status: "COMPLETED", governance: { ...qualified(), state: "closed" } };
  assert.deepEqual(parse([closed]).diagnostics.errors, []);
  assert.equal(parse([item("legacy")]).registryItems[0].governance, undefined);
  assert.match(parse([{ ...closed, governance: { ...closed.governance!, evidence: [] } }]).diagnostics.errors.join(" "), /Clôture invalide/);
  assert.match(parse([{ ...closed, dependencies: ["open"] }, item("open")]).diagnostics.errors.join(" "), /Dépendance non validée/);
  assert.match(parse([{ ...closed, status: "READY" }]).diagnostics.errors.join(" "), /Statut officiel non terminé/);
  assert.match(parse([{ ...item("relation"), governance: { ...newTaskGovernance(), relations: [{ targetId: "absent", disposition: "covered", reason: "À confirmer" }] } }]).diagnostics.errors.join(" "), /Relation invalide/);
});
