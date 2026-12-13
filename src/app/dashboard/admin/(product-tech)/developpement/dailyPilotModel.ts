import type { DevelopmentRegistryItem, MasterPlanView } from "./masterPlan";
import type { DeveloperLogCommit } from "./developerLog";
import { dependencyIssues, duplicateSuggestions, closureIssues } from "./taskGovernance.ts";

export const DAILY_BRIEF_CATEGORIES = [
  "PlanetLS",
  "Conciergerie et location saisonnière",
  "Intelligence artificielle",
  "VS Code, Next.js, Supabase et développement web",
  "Business, entrepreneuriat et freelance",
] as const;
export const DAILY_TOOLS = ["Codex", "Cline", "Ollama", "ChatGPT"] as const;
export type DailyTool = typeof DAILY_TOOLS[number];
export type DailyReference = {
  observedAt: string;
  branch: string | null;
  sha: string | null;
  synchronization: { ahead: number; behind: number } | null;
  environment: "cloud" | "local" | null;
};

export function suggestDailyTool(item: DevelopmentRegistryItem): { tool: DailyTool; reason: string } {
  if (item.priority === "P0" || /sécurité|auth|rls|migration|postgres|supabase|architecture|logique métier|refactor|tests? complexes?/i.test(`${item.domain} ${item.title} ${item.summary}`)) {
    return { tool: "Codex", reason: "Qualification technique et contrôles sensibles." };
  }
  if (item.type === "decision") return { tool: "ChatGPT", reason: "Préparer les options et l’arbitrage humain." };
  if (item.type === "documentation") return { tool: "Ollama", reason: "Relecture bornée, sans donnée confidentielle." };
  if (/ux|ui\b|responsive|visuel|interface|css|icône|espacement/i.test(`${item.domain} ${item.title}`) &&
      /audit|correction|ajustement|cohérence|responsive|espacement|icône/i.test(item.title)) return { tool: "Cline", reason: "Correction d’interface bornée après attribution du périmètre." };
  return { tool: "Codex", reason: "Implémentation technique : complexité à qualifier avant délégation moins coûteuse." };
}

export function buildDailyPilot(plan: MasterPlanView, commits: DeveloperLogCommit[], now: string) {
  const day = (date: Date) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris" }).format(date);
  const today = day(new Date(now));
  const yesterday = new Date(`${today}T12:00:00Z`);
  yesterday.setUTCDate(yesterday.getUTCDate() - 1);
  const yesterdayKey = day(yesterday);
  const valid = plan.diagnostics.source === "structured" && plan.diagnostics.errors.length === 0;
  const remaining = valid ? plan.registryItems.filter(item => !["COMPLETED", "DEFERRED"].includes(item.status)) : [];
  const ordered = [...remaining].sort((a, b) => a.priority.localeCompare(b.priority) || a.trackingId.localeCompare(b.trackingId, "fr", { numeric: true }));
  const qualifications = (valid ? plan.registryItems : []).map(item => {
    const duplicates = duplicateSuggestions(item, plan.registryItems);
    const blockedBy = dependencyIssues(item, plan.registryItems);
    const covered = duplicates.some(relation => relation.disposition === "covered" && relation.confirmed);
    const state = item.governance?.state ?? "to_verify";
    const actionable = !blockedBy.length && !covered && item.priority !== "P4" && !["COMPLETED", "DEFERRED"].includes(item.status) &&
      !["design", "business_validated", "implemented", "tested", "acceptance_validated", "closed", "blocked", "deferred", "abandoned"].includes(state);
    return { item, state, duplicates, blockedBy, covered, actionable };
  });
  const configuration = plan.sections.find(section => section.title === "Registre unique des configurations temporaires");
  const launch = plan.sections.find(section => section.title === "Intégration à la checklist de lancement et au centre Administration");
  return {
    today, yesterday: yesterdayKey, valid,
    inProgress: ordered.filter(item => item.status === "IN_PROGRESS"),
    priorities: ordered.filter(item => qualifications.find(row => row.item.id === item.id)?.actionable).slice(0, 6), remainingCount: remaining.length,
    qualifications,
    blockers: qualifications.filter(row => row.blockedBy.length).map(row => row.item),
    waitingValidation: qualifications.filter(row => ["business_validated", "tested", "acceptance_validated"].includes(row.state)),
    implemented: qualifications.filter(row => row.state === "implemented"),
    closed: qualifications.filter(row => row.state === "closed" && !row.blockedBy.length && !closureIssues(row.item.governance).length),
    decisions: ordered.filter(item => item.type === "decision"),
    yesterdayCommits: commits.filter(commit => !Number.isNaN(Date.parse(commit.date)) && day(new Date(commit.date)) === yesterdayKey),
    configurationRows: configuration?.content.split("\n").filter(line => line.startsWith("| ") && !line.startsWith("| Élément") && !/^\|[\s|-]+$/.test(line)).map(line => line.split("|").slice(1, -1).map(cell => cell.trim())) ?? [],
    launchChecklist: launch?.content.split("\n").filter(line => /^- \[[ x]\]/.test(line)).map(line => ({ checked: line.startsWith("- [x]"), text: line.slice(6).trim() })) ?? [],
  };
}
