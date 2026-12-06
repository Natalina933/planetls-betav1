import type { DevelopmentRegistryItem, MasterPlanView } from "./masterPlan";
import type { DeveloperLogCommit } from "./developerLog";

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
  if (item.priority === "P0" || /sécurité|auth|rls|migration/i.test(`${item.domain} ${item.title}`)) {
    return { tool: "Codex", reason: "Qualification technique et contrôles sensibles." };
  }
  if (item.type === "decision") return { tool: "ChatGPT", reason: "Préparer les options et l’arbitrage humain." };
  if (item.type === "documentation") return { tool: "Ollama", reason: "Relecture bornée, sans donnée confidentielle." };
  return { tool: "Cline", reason: "Réalisation ciblée après attribution de fichiers exclusifs." };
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
  const configuration = plan.sections.find(section => section.title === "Registre unique des configurations temporaires");
  const launch = plan.sections.find(section => section.title === "Intégration à la checklist de lancement et au centre Administration");
  return {
    today, yesterday: yesterdayKey, valid,
    inProgress: ordered.filter(item => item.status === "IN_PROGRESS"),
    priorities: ordered.slice(0, 6), remainingCount: remaining.length,
    blockers: ordered.filter(item => item.blocker || item.status === "BLOCKED"),
    decisions: ordered.filter(item => item.type === "decision"),
    yesterdayCommits: commits.filter(commit => !Number.isNaN(Date.parse(commit.date)) && day(new Date(commit.date)) === yesterdayKey),
    configurationRows: configuration?.content.split("\n").filter(line => line.startsWith("| ") && !line.startsWith("| Élément") && !/^\|[\s|-]+$/.test(line)).map(line => line.split("|").slice(1, -1).map(cell => cell.trim())) ?? [],
    launchChecklist: launch?.content.split("\n").filter(line => /^- \[[ x]\]/.test(line)).map(line => ({ checked: line.startsWith("- [x]"), text: line.slice(6).trim() })) ?? [],
  };
}
