import assert from "node:assert/strict";
import test from "node:test";
import { executeDailyPilotage } from "../server/admin/dailyPilotage.ts";

const workspaceId = "10000000-0000-4000-8000-000000000001";
const principalId = "10000000-0000-4000-8000-000000000002";
const appSessionId = "10000000-0000-4000-8000-000000000003";
const commandId = "10000000-0000-4000-8000-000000000004";
const date = "2026-12-07";
const sha = "a".repeat(40);
const body = { commandId, workspaceVersion: 1, expectedDayVersion: 0, operation: "add_personal", title: "Recette", priority: "P2" };
const deps: Parameters<typeof executeDailyPilotage>[0] = {
  workspaceId,
  authorize: async () => ({ identity: { principalId, appSessionId } }),
  registry: async () => ({ sha, plan: {
    diagnostics: { source: "structured", errors: [] },
    registryItems: [{ id: "PLS-TEST", status: "READY", priority: "P2", dependencies: [], blocker: "" }],
  } }),
};

test("refus sans session, rôle non administratif ou MFA sans identité liée", async () => {
  const query = async () => assert.fail("stockage atteint avant autorisation");
  for (const status of [401, 403, 503] as const) {
    assert.equal((await executeDailyPilotage({ ...deps, query, authorize: async () => ({ status }) }, date)).status, status);
  }
  const result = await executeDailyPilotage({ ...deps, query, authorize: async () => ({ identity: { principalId, appSessionId: "" } }) }, date);
  assert.deepEqual(result, { status: 403, body: { code: "MFA_REQUIRED" } });
});

test("SQL reçoit le workspace et l’identité serveur, sans données internes dans la réponse", async () => {
  const result = await executeDailyPilotage({ ...deps, query: async (sql, params) => {
    assert.match(sql, /pilotage_private\.read_day/);
    assert.deepEqual(params, [workspaceId, principalId, appSessionId, date]);
    return { date, timeZone: "Europe/Paris", workspaceVersion: 1, dayVersion: 0, entries: [], events: ["interne"] };
  } }, date);
  assert.deepEqual(result, { status: 200, body: { date, timeZone: "Europe/Paris", workspaceVersion: 1, dayVersion: 0, entries: [] } });
  assert.equal((await executeDailyPilotage({ ...deps, query: async () => assert.fail() }, date, { body: { ...body, workspaceId } })).status, 400);
});

test("refus inter-workspace et révocation MFA renvoyés par le contrat SQL", async () => {
  for (const [message, code] of [["PILOTAGE_NOT_FOUND", "FORBIDDEN"], ["PILOTAGE_MFA_REQUIRED", "MFA_REQUIRED"]]) {
    const query = async () => { throw { code: "42501", message }; };
    for (const request of [undefined, { body }]) {
      assert.deepEqual(await executeDailyPilotage({ ...deps, query }, date, request), { status: 403, body: { code } });
    }
  }
});

test("versions et commande transmises en un seul appel, reçu confirmé uniquement si concordant", async () => {
  const query: NonNullable<typeof deps.query> = async (sql, params) => {
    assert.match(sql, /pilotage_private\.command/);
    assert.deepEqual(params.slice(0, 5), [workspaceId, principalId, appSessionId, commandId, 1]);
    assert.deepEqual(params[5], { taskId: commandId, operation: "select_task", expectedDayVersion: 0, title: "Recette", priority: "P2", origin: "personal", date });
    return { commandId, workspaceId, date, version: 2, operation: "select_task", taskId: commandId, confirmed: true };
  };
  assert.equal((await executeDailyPilotage({ ...deps, query }, date, { body })).status, 200);
  assert.deepEqual(await executeDailyPilotage({ ...deps, query: async () => ({ confirmed: true }) }, date, { body }),
    { status: 503, body: { code: "OUTCOME_UNKNOWN" } });
});

test("mission issue du registre serveur et priorité obtenue du registre", async () => {
  const result = await executeDailyPilotage({ ...deps, query: async (_sql, params) => {
    const command = params[5] as { taskId: string; masterPlanRef: string; title?: string; priority: string };
    assert.equal(command.masterPlanRef, "PLS-TEST");
    assert.equal(command.title, undefined);
    assert.equal(command.priority, "P2");
    assert.deepEqual(params[6], { sha, items: {
      "PLS-TEST": { status: "READY", ready: true, canComplete: false },
    } });
    return { commandId, workspaceId, date, version: 2, operation: "select_task", taskId: command.taskId, confirmed: true };
  } }, date, { body: { commandId, workspaceVersion: 1, expectedDayVersion: 0, operation: "select_mission", reference: "PLS-TEST" } });
  assert.equal(result.status, 200);
});

test("une dépendance historique terminée sans preuve reste ouverte dans la projection SQL", async () => {
  const registry = await deps.registry();
  const base = registry.plan.registryItems[0];
  registry.plan.registryItems = [
    { ...base, dependencies: ["PLS-ARCHIVE"] },
    { ...base, id: "PLS-ARCHIVE", status: "COMPLETED" },
  ];
  const result = await executeDailyPilotage({ ...deps, registry: async () => registry, query: async (_sql, params) => {
    assert.deepEqual(params[6], { sha, items: {
      "PLS-TEST": { status: "READY", ready: false, canComplete: false },
      "PLS-ARCHIVE": { status: "COMPLETED", ready: true, canComplete: false },
    } });
    throw { code: "23514" };
  } }, date, { body });
  assert.equal(result.status, 422);
});

test("le report exige un accusé concordant avec la date cible et transmet les versions attendues", async () => {
  const targetDate = "2026-12-08";
  const carry = { operation: "carry", expectedDayVersion: 4, targetDate, expectedTargetVersion: 0 };
  for (const acknowledgedTarget of [targetDate, date]) {
    const result = await executeDailyPilotage({ ...deps, query: async (_sql, params) => {
      assert.deepEqual(params[5], { ...carry, date });
      return { workspaceId, commandId, version: 2, date, taskId: null, operation: "carry", targetDate: acknowledgedTarget, confirmed: true };
    } }, date, { body: { ...carry, workspaceVersion: 1, commandId } });
    assert.equal(result.status, acknowledgedTarget === targetDate ? 200 : 503);
  }
});

test("conflit de versions, stockage absent et perte d’accusé distingués", async () => {
  for (const [sqlState, status, code] of [[ "40001", 409, "CONFLICT"], ["42883", 503, "STORAGE_UNAVAILABLE"], ["08006", 503, "OUTCOME_UNKNOWN"]]) {
    const query = async () => { throw { code: sqlState, message: "détail confidentiel" }; };
    assert.deepEqual(await executeDailyPilotage({ ...deps, query }, date, { body }), { status, body: { code } });
  }
  assert.deepEqual(await executeDailyPilotage(deps, date), { status: 503, body: { code: "STORAGE_UNAVAILABLE" } });
});

test("affectation et transition transmettent la version d’occurrence sans la recalculer", async () => {
  const taskId = "10000000-0000-4000-8000-000000000005";
  for (const action of [
    { operation: "assign", actor: "Nat", feature: "pilotage", scopes: [{ kind: "file", path: "src/example.ts" }] },
    { operation: "transition", status: "blocked", reason: "Dépendance indisponible" },
  ]) {
    const request = { ...action, commandId, workspaceVersion: 8, expectedDayVersion: 4, expectedTaskVersion: 2, taskId };
    const result = await executeDailyPilotage({ ...deps, query: async (_sql, params) => {
      assert.equal(params[4], 8);
      assert.deepEqual(params[5], { ...action, expectedDayVersion: 4, expectedTaskVersion: 2, taskId, date });
      return { workspaceId, commandId, version: 9, date, taskId, operation: action.operation, confirmed: true };
    } }, date, { body: request });
    assert.equal(result.status, 200);
  }
});
