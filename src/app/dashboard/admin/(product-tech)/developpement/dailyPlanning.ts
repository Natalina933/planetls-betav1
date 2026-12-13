/** PILOTAGE-QUOTIDIEN-01B: pure domain contract, without storage or agent execution. */
import { closureIssues, type TaskGovernance } from "./taskGovernance.ts";
export const PLANNING_TIME_ZONE = "Europe/Paris";
export const DAILY_PRIORITY_LABELS = { P0: "Critique", P1: "Haute", P2: "Normale", P3: "Faible" } as const;
export type PlanningPriority = keyof typeof DAILY_PRIORITY_LABELS;
export type PlanningActor = "ChatGPT/Doty" | "Codex" | "Cline" | "Ollama" | "Nat";
export type PlanningStatus = "todo" | "in_progress" | "review" | "completed" | "blocked" | "deferred" | "cancelled";
export type DeclaredScope = { kind: "file" | "directory"; path: string };
export type PlanningTask = {
  id: string; title: string; origin: "master_plan" | "personal" | "brief";
  masterPlanRef?: string; briefRef?: string; priority: PlanningPriority;
  dependencies: string[]; scopes: DeclaredScope[];
};
export type AssignmentEvent = { at: string; by: PlanningActor; actor: PlanningActor; scopes: DeclaredScope[]; feature?: string };
export type DailyEntry = {
  governance?: TaskGovernance;
  feature?: string;
  taskId: string; status: PlanningStatus; actor?: PlanningActor; scopes: DeclaredScope[];
  blockedReason?: string; assignments: AssignmentEvent[];
  tests: { command: string; result: "pass" | "fail" | "not_run"; evidence?: string }[];
  commits: string[]; notes: string[];
  carriedFrom?: string;
};
export type CarryEvent = { taskId: string; from: string; to: string; previousStatus: PlanningStatus };
export type DailySummary = {
  preparedAt: string; entries: Pick<DailyEntry, "taskId" | "status" | "tests" | "commits" | "notes">[];
  validation: { by: "Nat"; at: string } | null;
};
export type WorkDay = {
  date: string; timeZone: typeof PLANNING_TIME_ZONE; entries: DailyEntry[];
  carryHistory: CarryEvent[]; summary: DailySummary | null;
};
export type WorkCalendar = { weekdays: number[]; includedDates: string[]; excludedDates: string[] };

const transitions: Record<PlanningStatus, readonly PlanningStatus[]> = {
  todo: ["in_progress", "blocked", "deferred", "cancelled"],
  in_progress: ["review", "blocked", "deferred", "cancelled"],
  review: ["in_progress", "completed", "blocked", "deferred", "cancelled"],
  blocked: ["todo", "in_progress", "deferred", "cancelled"],
  deferred: [], completed: [], cancelled: [],
};
export function canTransition(from: PlanningStatus, to: PlanningStatus): boolean {
  return transitions[from].includes(to);
}
function parseDay(day: string): Date {
  const date = new Date(`${day}T12:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== day) throw new Error("Date de journée invalide.");
  return date;
}
export function parisDay(instant: string): string {
  const date = new Date(instant);
  if (Number.isNaN(date.getTime()) || !/(Z|[+-]\d{2}:\d{2})$/.test(instant)) throw new Error("Instant avec fuseau requis.");
  return new Intl.DateTimeFormat("sv-SE", { timeZone: PLANNING_TIME_ZONE }).format(date);
}
export function nextWorkDay(day: string, calendar: WorkCalendar): string {
  if (calendar.weekdays.some(value => !Number.isInteger(value) || value < 0 || value > 6)) throw new Error("Calendrier invalide.");
  [...calendar.includedDates, ...calendar.excludedDates].forEach(parseDay);
  const date = parseDay(day);
  // Bounded search also handles calendars with no recurring working day.
  for (let offset = 0; offset < 3660; offset++) {
    date.setUTCDate(date.getUTCDate() + 1);
    const key = date.toISOString().slice(0, 10);
    if (!calendar.excludedDates.includes(key) && (calendar.includedDates.includes(key) || calendar.weekdays.includes(date.getUTCDay()))) return key;
  }
  throw new Error("Aucun prochain jour de travail dans les dix ans.");
}
function normalizeScope(scope: DeclaredScope): string {
  const path = scope.path.replaceAll("\\", "/").replace(/^\.\//, "").replace(/\/+$/, "");
  if (!path || path.startsWith("/") || path.includes(":") || path.split("/").some(part => !part || part === "." || part === "..")) throw new Error("Périmètre relatif au dépôt requis, sans glob ni traversée.");
  if (/[*?\[\]]/.test(path)) throw new Error("Les globs ne sont pas des périmètres déclarés.");
  // Conservative across the Windows and other workstations.
  return path.toLowerCase();
}
export function scopesOverlap(left: DeclaredScope[], right: DeclaredScope[]): boolean {
  const a = left.map(scope => ({ ...scope, path: normalizeScope(scope) }));
  const b = right.map(scope => ({ ...scope, path: normalizeScope(scope) }));
  return a.some(x => b.some(y => x.path === y.path || (x.kind === "directory" && y.path.startsWith(`${x.path}/`)) || (y.kind === "directory" && x.path.startsWith(`${y.path}/`))));
}
const active = (entry: DailyEntry) => entry.status === "in_progress" || entry.status === "review";
export function assignmentConflicts(day: WorkDay, candidate: DailyEntry): string[] {
  candidate.scopes.forEach(normalizeScope);
  if (!candidate.actor || !active(candidate)) return [];
  return day.entries.filter(entry => entry.taskId !== candidate.taskId && entry.actor && active(entry) &&
    ((candidate.feature && candidate.feature === entry.feature) || scopesOverlap(entry.scopes, candidate.scopes))).map(entry => entry.taskId);
}
export function assignTask(day: WorkDay, taskId: string, actor: PlanningActor, scopes: DeclaredScope[], by: PlanningActor, at: string, feature?: string): WorkDay {
  parisDay(at);
  const entry = day.entries.find(item => item.taskId === taskId);
  if (!entry || ["completed", "cancelled", "deferred"].includes(entry.status)) throw new Error("Affectation impossible.");
  scopes.forEach(normalizeScope);
  const candidate = { ...entry, actor, feature: feature?.trim() || entry.feature, scopes: structuredClone(scopes) };
  // Reserve the scope even when assigning a task that has not started yet.
  if (assignmentConflicts(day, { ...candidate, status: "in_progress" }).length) throw new Error("Affectation incompatible avec un périmètre actif.");
  candidate.assignments = [...entry.assignments, { at, by, actor, scopes: structuredClone(scopes), feature: candidate.feature }];
  return { ...day, summary: null, entries: day.entries.map(item => item.taskId === taskId ? candidate : item) };
}
export function transitionTask(day: WorkDay, taskId: string, status: PlanningStatus, reason?: string): WorkDay {
  const entry = day.entries.find(item => item.taskId === taskId);
  if (!entry || !canTransition(entry.status, status)) throw new Error("Transition interdite.");
  if (status === "blocked" && !reason?.trim()) throw new Error("Motif de blocage requis.");
  if (status === "completed") {
    const issues = closureIssues(entry.governance);
    if (issues.length) throw new Error(`Clôture refusée : ${issues.join(" ")}`);
  }
  const candidate = { ...entry, status, governance: status === "completed" && entry.governance ? { ...entry.governance, state: "closed" as const } : entry.governance, blockedReason: status === "blocked" ? reason : undefined };
  if (active(candidate) && !candidate.actor) throw new Error("Affectation requise avant activation.");
  if (assignmentConflicts(day, candidate).length) throw new Error("Périmètre actif incompatible.");
  return { ...day, summary: null, entries: day.entries.map(item => item.taskId === taskId ? candidate : item) };
}
export function rankRecommendations(tasks: PlanningTask[], completedIds: readonly string[]) {
  return tasks.map(task => ({ task, blockedBy: task.dependencies.filter(id => !completedIds.includes(id)) }))
    .sort((a, b) => Number(a.blockedBy.length > 0) - Number(b.blockedBy.length > 0) || a.task.priority.localeCompare(b.task.priority) || a.task.id.localeCompare(b.task.id));
}
export function prepareCarryOver(source: WorkDay, calendar: WorkCalendar, existing?: WorkDay): WorkDay {
  const date = nextWorkDay(source.date, calendar);
  if (existing && (existing.date !== date || existing.timeZone !== PLANNING_TIME_ZONE)) throw new Error("Journée cible incompatible.");
  const target: WorkDay = structuredClone(existing ?? { date, timeZone: PLANNING_TIME_ZONE, entries: [], carryHistory: [], summary: null });
  for (const entry of source.entries) {
    if (["completed", "cancelled"].includes(entry.status) || target.entries.some(item => item.taskId === entry.taskId)) continue;
    const governance = entry.governance ? { ...structuredClone(entry.governance), state: "to_verify" as const, evidence: [], objectiveReached: false, verifiedAt: undefined, reason: "" } : undefined;
    target.entries.push({ ...structuredClone(entry), governance, status: entry.status === "blocked" ? "blocked" : "todo", carriedFrom: source.date, tests: [], commits: [], notes: [] });
    target.carryHistory.push({ taskId: entry.taskId, from: source.date, to: date, previousStatus: entry.status });
    target.summary = null;
  }
  return target;
}
export function prepareDailySummary(day: WorkDay, at: string): DailySummary {
  parisDay(at);
  return { preparedAt: at, entries: day.entries.map(({ taskId, status, tests, commits, notes }) => structuredClone({ taskId, status, tests, commits, notes })), validation: null };
}
export function validateDailySummary(summary: DailySummary, at: string): DailySummary {
  if (new Date(at).getTime() < new Date(summary.preparedAt).getTime()) throw new Error("Validation antérieure au bilan.");
  parisDay(at);
  return { ...structuredClone(summary), validation: { by: "Nat", at } };
}
