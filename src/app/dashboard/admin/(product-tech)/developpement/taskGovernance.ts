import { z } from "zod";
import type { DevelopmentRegistryItem } from "./masterPlan";

export const PROGRESS_LABELS = {
  to_verify: "À vérifier", design: "Conception", business_validated: "Validé métier",
  to_implement: "À implémenter", in_progress: "En cours", implemented: "Implémenté",
  tested: "Testé", acceptance_validated: "Validé en recette", blocked: "Bloqué",
  deferred: "Reporté", abandoned: "Abandonné", closed: "Clôturé",
} as const;
export const EVIDENCE_LABELS = {
  unit: "Tests unitaires", server: "Tests serveur", typecheck: "Typecheck", lint: "Lint",
  build: "Build", playwright: "Playwright", browser: "Recette navigateur",
  database: "Supabase / PostgreSQL / RLS", commit: "Commit Git", staging: "Staging", human: "Validation humaine",
} as const;
export type ProgressState = keyof typeof PROGRESS_LABELS;
export type EvidenceKind = keyof typeof EVIDENCE_LABELS;
const text = z.string().trim().min(1);
export const taskGovernanceSchema = z.object({
  state: z.enum(Object.keys(PROGRESS_LABELS) as [ProgressState, ...ProgressState[]]),
  advancement: z.enum(["design", "implementation", "verification", "acceptance"]).optional(),
  requiredEvidence: z.array(z.enum(Object.keys(EVIDENCE_LABELS) as [EvidenceKind, ...EvidenceKind[]])).default([]),
  evidence: z.array(z.object({ kind: z.enum(Object.keys(EVIDENCE_LABELS) as [EvidenceKind, ...EvidenceKind[]]),
    result: z.enum(["pass", "fail", "not_run"]), reference: text, at: z.iso.datetime(), by: text })).default([]),
  verifiedAt: z.iso.datetime().optional(),
  objectiveReached: z.boolean().default(false),
  reason: z.string().default(""),
  criticalActions: z.array(z.object({ id: text, resolved: z.boolean(), justification: z.string().optional() })).default([]),
  gates: z.array(z.object({ title: text, kind: z.enum(["p0", "migration", "security"]), resolved: z.boolean() })).default([]),
  relations: z.array(z.object({ targetId: text, disposition: z.enum(["covered", "merge", "verify", "distinct"]),
    reason: text, confirmedBy: text.optional() })).default([]),
  factors: z.object({ security: z.boolean(), betaBlocker: z.boolean(), userImpact: z.number().int().min(0).max(3),
    regressionRisk: z.number().int().min(0).max(3), businessValue: z.number().int().min(0).max(3),
    complexity: z.number().int().min(1).max(3), urgency: z.boolean() }).optional(),
});
export type TaskGovernance = z.infer<typeof taskGovernanceSchema>;
export const newTaskGovernance = (): TaskGovernance => taskGovernanceSchema.parse({ state: "to_verify" });

export function closureIssues(governance?: TaskGovernance): string[] {
  if (!governance) return ["Qualification historique à vérifier."];
  const issues: string[] = [];
  if (!["acceptance_validated", "closed"].includes(governance.state)) issues.push("Recette non validée.");
  if (!governance.objectiveReached) issues.push("Objectif non confirmé.");
  if (!governance.requiredEvidence.length) issues.push("Preuves attendues non définies.");
  for (const kind of new Set([...governance.requiredEvidence, "human" as const])) {
    const records = governance.evidence.filter(proof => proof.kind === kind).reverse().sort((a, b) => b.at.localeCompare(a.at));
    if (records[0]?.result !== "pass") issues.push(`Preuve manquante ou en échec : ${EVIDENCE_LABELS[kind]}.`);
  }
  if (!governance.verifiedAt) issues.push("Dernière vérification non renseignée.");
  if (governance.verifiedAt && governance.evidence.some(proof => proof.at > governance.verifiedAt!)) issues.push("Vérification antérieure aux dernières preuves.");
  if (!governance.reason.trim()) issues.push("Raison de clôture requise.");
  for (const gate of governance.gates.filter(gate => !gate.resolved)) issues.push(`Prérequis : ${gate.title}.`);
  for (const action of governance.criticalActions.filter(action => !action.resolved && !action.justification?.trim())) issues.push(`Action critique ouverte : ${action.id}.`);
  return issues;
}
type GovernedDependency = Pick<DevelopmentRegistryItem, "id" | "status" | "blocker" | "dependencies" | "governance">;

export function isVerifiedClosed(item: Pick<GovernedDependency, "governance" | "blocker">): boolean {
  return item.governance?.state === "closed" && !item.blocker && !closureIssues(item.governance).length;
}
export function dependencyIssues(item: GovernedDependency, items: GovernedDependency[], chain: string[] = []): string[] {
  if (chain.includes(item.id)) return [`Cycle de dépendances : ${[...chain, item.id].join(" → ")}.`];
  const issues = item.blocker ? [item.blocker] : [];
  if (item.status === "BLOCKED" || item.governance?.state === "blocked") issues.push(`${item.id} est bloquée.`);
  for (const gate of item.governance?.gates ?? []) if (!gate.resolved) issues.push(`Prérequis ${gate.kind} : ${gate.title}.`);
  for (const id of item.dependencies) {
    // Only canonical stable IDs; trackingId changes with priority and registry order.
    const dependency = items.find(candidate => candidate.id === id);
    if (!dependency) issues.push(`Dépendance inconnue : ${id}.`);
    else {
      if (!isVerifiedClosed(dependency)) issues.push(`Dépendance non validée : ${id}${dependency.status === "COMPLETED" && !dependency.governance ? " (historique à vérifier)" : ""}.`);
      issues.push(...dependencyIssues(dependency, items, [...chain, item.id]));
    }
  }
  return [...new Set(issues)];
}
const normalize = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
type ComparableTask = { id: string; title: string; domain?: string; files?: string[]; governance?: TaskGovernance };
export function duplicateSuggestions(candidate: ComparableTask, items: ComparableTask[]) {
  return items.filter(item => item.id !== candidate.id).flatMap(item => {
    const relation = candidate.governance?.relations.find(relation => relation.targetId === item.id);
    if (relation) return [{ targetId: item.id, disposition: relation.disposition, reason: relation.reason, confirmed: Boolean(relation.confirmedBy) }];
    const left = normalize(candidate.title), right = normalize(item.title);
    const words = new Set(left.split(" ").filter(word => word.length > 2));
    const other = new Set(right.split(" ").filter(word => word.length > 2));
    const common = [...words].filter(word => other.has(word)).length;
    const similarity = common / Math.max(1, new Set([...words, ...other]).size);
    if (left === right && left) return [{ targetId: item.id, disposition: "merge" as const, reason: "Titres identiques ; périmètre à comparer avant fusion humaine.", confirmed: false }];
    if (similarity >= 0.55 && common >= 2) return [{ targetId: item.id, disposition: "verify" as const, reason: "Titres proches ; aucune couverture déduite automatiquement.", confirmed: false }];
    return [];
  });
}
export function recommendPriority(item: DevelopmentRegistryItem) {
  const f = item.governance?.factors;
  if (!f) return { priority: item.priority, reason: "Facteurs non qualifiés : priorité officielle conservée, à vérifier." };
  const score = f.userImpact + f.businessValue + f.regressionRisk - f.complexity + Math.min(item.dependencies.length, 2);
  return { priority: f.security || f.betaBlocker || f.urgency ? "P0" : score >= 5 ? "P1" : score >= 2 ? "P2" : "P3",
    reason: `Sécurité ${f.security}, bêta ${f.betaBlocker}, impact ${f.userImpact}, dépendances ${item.dependencies.length}, régression ${f.regressionRisk}, valeur ${f.businessValue}, complexité ${f.complexity}, urgence ${f.urgency}. À valider manuellement.` };
}
