import assert from "node:assert/strict";
import test from "node:test";
import { canTransition, parisDay, nextWorkDay, scopesOverlap, assignTask, transitionTask, rankRecommendations, prepareCarryOver, prepareDailySummary, validateDailySummary, type WorkDay, type DailyEntry, type PlanningTask, type PlanningStatus } from "../app/dashboard/admin/(product-tech)/developpement/dailyPlanning.ts";

const entry = (taskId: string): DailyEntry => ({ taskId, status: "todo", scopes: [], assignments: [], tests: [], commits: [], notes: [] });
const day = (): WorkDay => ({ date: "2026-12-06", timeZone: "Europe/Paris", entries: [entry("a"), entry("b")], carryHistory: [], summary: null });
const at = "2026-12-06T09:00:00Z";
const calendar = { weekdays: [0, 2, 4], includedDates: [], excludedDates: [] };
const file = [{ kind: "file" as const, path: "src/example.ts" }];

test("transitions : matrice complète, états terminaux et motif obligatoire", () => {
  const expected: Record<PlanningStatus, PlanningStatus[]> = {
    todo: ["in_progress", "blocked", "deferred", "cancelled"], in_progress: ["review", "blocked", "deferred", "cancelled"],
    review: ["in_progress", "completed", "blocked", "deferred", "cancelled"], blocked: ["todo", "in_progress", "deferred", "cancelled"],
    completed: [], deferred: [], cancelled: [],
  };
  for (const from of Object.keys(expected) as PlanningStatus[]) for (const to of Object.keys(expected) as PlanningStatus[]) assert.equal(canTransition(from, to), expected[from].includes(to));
  assert.throws(() => transitionTask(day(), "a", "completed"));
  assert.throws(() => transitionTask(day(), "a", "blocked"));
  assert.throws(() => transitionTask(day(), "a", "in_progress"));
  assert.equal(transitionTask(day(), "a", "blocked", "Attente de validation").entries[0].blockedReason, "Attente de validation");
});
test("priorités P0-P3 et dépendances absentes ou inachevées bloquantes", () => {
  const task = (id: string, priority: PlanningTask["priority"], dependencies: string[] = []): PlanningTask => ({ id, priority, dependencies, title: id, origin: "personal", scopes: [] });
  const tasks = [task("d", "P3"), task("c", "P2"), task("b", "P1"), task("a", "P0"), task("blocked", "P0", ["missing"])];
  assert.deepEqual(rankRecommendations(tasks, []).map(row => row.task.id), ["a", "b", "c", "d", "blocked"]);
  assert.deepEqual(rankRecommendations(tasks, []).at(-1)?.blockedBy, ["missing"]);
  assert.deepEqual(rankRecommendations(tasks, ["missing"]).find(row => row.task.id === "blocked")?.blockedBy, []);
});
test("périmètres fichiers/dossiers, Windows, frontières et chemins invalides", () => {
  assert.ok(scopesOverlap(file, [{ kind: "directory", path: "src" }]));
  assert.ok(scopesOverlap(file, [{ kind: "file", path: "SRC\\example.ts" }]));
  assert.ok(scopesOverlap([{ kind: "directory", path: "src/a" }], [{ kind: "directory", path: "src/a/b" }]));
  assert.equal(scopesOverlap(file, [{ kind: "directory", path: "src/ex" }]), false);
  assert.equal(scopesOverlap(file, [{ kind: "file", path: "src/other.ts" }]), false);
  for (const path of ["../secret", "/src", "src/**", "C:\\src"]) assert.throws(() => scopesOverlap([{ kind: "directory", path }], file));
});
test("affectations et activation : conflit refusé, indépendance autorisée, historique préservé", () => {
  const initial = day();
  let current = assignTask(initial, "a", "Codex", file, "Nat", at);
  current = transitionTask(current, "a", "in_progress");
  assert.throws(() => assignTask(current, "b", "Cline", file, "Nat", at));
  const independent = assignTask(current, "b", "Cline", [{ kind: "file", path: "docs/guide.md" }], "Nat", at);
  assert.equal(transitionTask(independent, "b", "in_progress").entries[1].actor, "Cline");
  assert.equal(initial.entries[0].assignments.length, 0);
  const reserved = assignTask(assignTask(initial, "a", "Codex", file, "Nat", at), "b", "Cline", file, "Nat", at);
  assert.throws(() => transitionTask(transitionTask(reserved, "a", "in_progress"), "b", "in_progress"));
});
test("jours Paris : minuit, heure été/hiver, invalides, calendrier libre et exceptions", () => {
  assert.equal(parisDay("2026-12-06T23:30:00Z"), "2026-12-07");
  assert.equal(parisDay("2026-07-06T22:30:00Z"), "2026-07-07");
  assert.equal(parisDay("2026-03-29T01:30:00Z"), "2026-03-29");
  assert.throws(() => parisDay("2026-12-06T12:00:00"));
  assert.equal(nextWorkDay("2026-12-06", calendar), "2026-12-08");
  assert.equal(nextWorkDay("2026-12-05", calendar), "2026-12-06");
  assert.equal(nextWorkDay("2026-12-06", { weekdays: [], includedDates: ["2026-12-09"], excludedDates: [] }), "2026-12-09");
  assert.equal(nextWorkDay("2026-12-06", { ...calendar, excludedDates: ["2026-12-08"] }), "2026-12-10");
  assert.throws(() => nextWorkDay("2026-02-30", calendar));
  assert.throws(() => nextWorkDay("2026-12-06", { weekdays: [], includedDates: [], excludedDates: [] }));
});
test("report idempotent sans mutation, preuves quotidiennes conservées à la source", () => {
  const source = day();
  source.entries[0].status = "review";
  source.entries[0].tests = [{ command: "test", result: "fail" }];
  source.entries[1].status = "completed";
  source.entries.push({ ...entry("blocked"), status: "blocked", blockedReason: "Dépendance" });
  const before = structuredClone(source);
  const target = prepareCarryOver(source, calendar);
  assert.deepEqual(source, before);
  assert.deepEqual(prepareCarryOver(source, calendar, target), target);
  assert.equal(target.entries.length, 2);
  assert.equal(target.entries[0].status, "todo");
  assert.deepEqual(target.entries[0].tests, []);
  assert.equal(target.entries[1].blockedReason, "Dépendance");
  assert.equal(target.carryHistory[0].previousStatus, "review");
  assert.equal(prepareCarryOver(target, calendar).entries[0].carriedFrom, target.date);
  assert.throws(() => prepareCarryOver(source, calendar, source));
});
test("bilan explicite sans PASS officiel, sans résultat inventé, validation manuelle", () => {
  const source = day();
  const summary = prepareDailySummary(source, at);
  assert.equal(summary.validation, null);
  assert.deepEqual(summary.entries[0].tests, []);
  assert.deepEqual(summary.entries[0].commits, []);
  assert.equal("masterPlanStatus" in summary, false);
  const validated = validateDailySummary(summary, at);
  assert.equal(validated.validation?.by, "Nat");
  assert.equal(summary.validation, null);
  assert.throws(() => validateDailySummary(summary, "2026-12-05T09:00:00Z"));
  const completed = { ...source, entries: [{ ...entry("a"), status: "completed" as const }] };
  assert.deepEqual(prepareDailySummary(completed, at).entries[0].tests, []);
});
