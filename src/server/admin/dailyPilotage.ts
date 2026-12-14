import { createHash } from "node:crypto";
import { z } from "zod";
import type { MasterPlanView } from "../../app/dashboard/admin/(product-tech)/developpement/masterPlan";
import { closureIssues, dependencyIssues } from "../../app/dashboard/admin/(product-tech)/developpement/taskGovernance.ts";

const uuid = z.uuid();
const version = z.int().positive();
const dayVersion = z.int().nonnegative();
const priority = z.enum(["P0", "P1", "P2", "P3"]);
const actor = z.enum(["Codex", "Cline", "Ollama", "ChatGPT/Doty", "Nat"]);
const status = z.enum(["todo", "in_progress", "review", "completed", "blocked", "deferred", "cancelled"]);
const scope = z.object({ kind: z.enum(["file", "directory"]), path: z.string().min(1).max(500) });
const envelope = { commandId: uuid, workspaceVersion: version, expectedDayVersion: dayVersion };
const occurrence = { taskId: uuid, expectedTaskVersion: version };
const evidence = { ...envelope, ...occurrence, operation: z.literal("evidence"),
  source: z.string().trim().min(1).max(500), observedAt: z.iso.datetime() };
const input = z.discriminatedUnion("operation", [
  z.strictObject({ ...envelope, operation: z.literal("create_day") }),
  z.strictObject({ ...envelope, operation: z.literal("select_mission"), reference: z.string().min(1).max(200) }),
  z.strictObject({ ...envelope, operation: z.literal("add_personal"), title: z.string().trim().min(1).max(200), priority }),
  z.strictObject({ ...envelope, ...occurrence, operation: z.literal("assign"), actor, scopes: z.array(scope).max(50),
    feature: z.string().trim().min(1).max(200).optional() }),
  z.strictObject({ ...envelope, ...occurrence, operation: z.literal("transition"), status, reason: z.string().trim().max(500) }),
  z.strictObject({ ...envelope, ...occurrence, operation: z.literal("update_task"), priority }),
  z.strictObject({ ...envelope, ...occurrence, operation: z.literal("dependencies"), dependencies: z.array(uuid).max(50) }),
  z.strictObject({ ...envelope, operation: z.literal("carry"), targetDate: z.iso.date(), expectedTargetVersion: dayVersion }),
  z.strictObject({ ...envelope, operation: z.literal("prepare_summary") }),
  z.strictObject({ ...envelope, operation: z.literal("validate_summary"), revision: version }),
  z.discriminatedUnion("kind", [
    z.strictObject({ ...evidence, kind: z.literal("test"), command: z.string().trim().min(1).max(500), result: z.enum(["pass", "fail", "not_run"]) }),
    z.strictObject({ ...evidence, kind: z.literal("commit"), sha: z.string().regex(/^[0-9a-f]{40}$/) }),
  ]),
]);

const snapshot = z.object({
  date: z.iso.date(), timeZone: z.literal("Europe/Paris"), workspaceVersion: version, dayVersion,
  entries: z.array(z.object({
    task_id: uuid, version, status, daily_priority: priority, actor: actor.nullable(),
    blocked_reason: z.string().nullable(), scopes: z.array(scope), feature: z.string().nullable().optional(),
    task: z.object({
      origin: z.enum(["master_plan", "personal", "brief"]),
      master_plan_ref: z.string().nullable(), local_title: z.string().nullable(),
    }),
  })),
});

const receipt = z.object({
  commandId: uuid, workspaceId: uuid, version, date: z.iso.date(),
  operation: z.string(), taskId: uuid.nullable(), confirmed: z.literal(true), targetDate: z.iso.date().nullish(),
});

export type PilotageIdentity = { principalId: string; appSessionId: string };
export type PilotageQuery = (sql: string, params: readonly unknown[]) => Promise<unknown>;
type Registry = {
  sha: string;
  plan: {
    diagnostics: Pick<MasterPlanView["diagnostics"], "source" | "errors">;
    registryItems: Pick<MasterPlanView["registryItems"][number], "id" | "status" | "priority" | "dependencies" | "blocker" | "governance">[];
  };
};
type Dependencies = {
  authorize: () => Promise<{ identity: PilotageIdentity } | { status: 401 | 403 | 503 }>;
  workspaceId: string | undefined;
  query?: PilotageQuery;
  registry: () => Promise<Registry>;
};

function failure(status: number, code: string) {
  return { status, body: { code } };
}

function storageFailure(error: unknown, writing: boolean) {
  const { code, message } = z.object({ code: z.string().optional(), message: z.string().optional() })
    .safeParse(error).data ?? {};
  if (code === "42501" && message === "PILOTAGE_MFA_REQUIRED") return failure(403, "MFA_REQUIRED");
  if (code === "42501" && ["PILOTAGE_NOT_FOUND", "PILOTAGE_FORBIDDEN"].includes(message ?? "")) return failure(403, "FORBIDDEN");
  if (code === "40001" || code === "23505") return failure(409, "CONFLICT");
  if (code === "23514" || code === "22023") return failure(422, "COMMAND_REFUSED");
  if (["55000", "42883", "3F000", "42501", "55P03"].includes(code ?? "")) return failure(503, "STORAGE_UNAVAILABLE");
  return failure(503, writing ? "OUTCOME_UNKNOWN" : "STORAGE_UNAVAILABLE");
}

function officialTaskId(workspace: string, reference: string) {
  const hash = createHash("sha256").update(workspace + ":" + reference).digest("hex");
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-8${hash.slice(13, 16)}-8${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}

export async function executeDailyPilotage(deps: Dependencies, date: string, request?: { body: unknown }) {
  const access = await deps.authorize().catch(() => ({ status: 503 as const }));
  if ("status" in access) {
    const codes = { 401: "UNAUTHENTICATED", 403: "FORBIDDEN", 503: "ACCESS_UNAVAILABLE" };
    return failure(access.status, codes[access.status]);
  }
  const { principalId, appSessionId } = access.identity;
  if (!uuid.safeParse(principalId).success || !uuid.safeParse(appSessionId).success) return failure(403, "MFA_REQUIRED");
  const workspace = uuid.safeParse(deps.workspaceId);
  const query = deps.query;
  if (!workspace.success || !query) return failure(503, "STORAGE_UNAVAILABLE");
  if (!z.iso.date().safeParse(date).success) return failure(400, "INVALID_DATE");
  const context = [workspace.data, principalId, appSessionId] as const;

  if (!request) {
    try {
      const day = snapshot.parse(await query("select pilotage_private.read_day($1::uuid, $2::uuid, $3::uuid, $4::date) as result", [...context, date]));
      if (day.date !== date) return failure(503, "STORAGE_UNAVAILABLE");
      return { status: 200, body: day };
    } catch (error) {
      return storageFailure(error, false);
    }
  }

  const parsed = input.safeParse(request.body);
  if (!parsed.success) return failure(400, "INVALID_COMMAND");
  const { commandId, workspaceVersion, ...details } = parsed.data;
  const registry = await deps.registry().catch(() => null);
  if (!registry || !/^[0-9a-f]{40}$/.test(registry.sha) || registry.plan.diagnostics.source !== "structured" ||
      registry.plan.diagnostics.errors.length) return failure(503, "REGISTRY_UNAVAILABLE");
  const items = Object.fromEntries(registry.plan.registryItems.map(item => {
    const ready = dependencyIssues(item, registry.plan.registryItems).length === 0;
    return [item.id, { status: item.status, ready, canComplete: ready && closureIssues(item.governance).length === 0 }];
  }));
  let command: Record<string, unknown> = details;
  if (details.operation === "select_mission") {
    const item = registry.plan.registryItems.find(item => item.id === details.reference);
    if (!item || !priority.safeParse(item.priority).success) return failure(422, "UNKNOWN_MISSION");
    command = { operation: "select_task", expectedDayVersion: details.expectedDayVersion, origin: "master_plan",
      taskId: officialTaskId(workspace.data, item.id), masterPlanRef: item.id, priority: item.priority };
  } else if (details.operation === "add_personal") {
    command = { ...details, operation: "select_task", origin: "personal", taskId: commandId };
  }
  try {
    const result = receipt.parse(await query(
      "select pilotage_private.command($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::bigint, $6::jsonb, $7::jsonb) as result",
      [...context, commandId, workspaceVersion, { ...command, date }, { sha: registry.sha, items }],
    ));
    if (result.commandId !== commandId || result.workspaceId !== workspace.data || result.date !== date ||
        result.operation !== command.operation || result.taskId !== (command.taskId ?? null) ||
        (result.targetDate ?? null) !== (command.targetDate ?? null) ||
        result.version !== workspaceVersion + 1) return failure(503, "OUTCOME_UNKNOWN");
    return { status: 200, body: result };
  } catch (error) {
    return storageFailure(error, true);
  }
}
