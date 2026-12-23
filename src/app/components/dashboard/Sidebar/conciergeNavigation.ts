import type { DisplayMode } from "../../../../features/shared/displayModes";

type Entry = { label: string; path: string };

export const CONCIERGE_GROUPS_KEY = "planetls-concierge-sidebar-groups";
export const CONCIERGE_RAIL_KEY = "planetls-concierge-sidebar-rail";

export function parseConciergeGroups(value: string | null, sections: readonly string[]): string[] {
  try {
    const stored: unknown = JSON.parse(value ?? "[]");
    if (!Array.isArray(stored)) return [];
    return sections.filter(section => stored.includes(section)
      || (section === "Services et commercial" && stored.includes("Services et partenaires")));
  } catch {
    return [];
  }
}

export function groupConciergeNavigation<T extends Entry & { section?: string }>(items: readonly T[]) {
  const groups: { section?: string; items: T[] }[] = [];
  for (const item of items) {
    if (item.section || groups.length === 0) groups.push({ section: item.section, items: [] });
    groups[groups.length - 1].items.push(item);
  }
  return groups;
}

const dailyPaths = new Set(["", "/planning", "/missions", "/sejours", "/logements", "/messages", "/profile?tab=overview"]
  .map(suffix => "/dashboard/concierge" + suffix));

export function conciergeGroupsForMode<T extends Entry & { section?: string }>(items: readonly T[], mode: DisplayMode) {
  if (mode !== "simple") return groupConciergeNavigation(items);
  return [
    { section: undefined, items: items.filter(item => dailyPaths.has(item.path)) },
    { section: "Toutes les autres fonctionnalités", items: items.filter(item => !dailyPaths.has(item.path)) },
  ].filter(group => group.items.length);
}

/** Une seule entrée courante, même lorsque deux liens partagent une destination. */
export function getConciergeActiveLabel(items: Entry[], pathname: string, query: string, profileTabs?: readonly string[]) {
  const activePath = pathname === "/dashboard/concierge/interventions/new"
    ? "/dashboard/concierge/missions"
    : pathname;
  const params = new URLSearchParams(query);
  const tab = params.get("tab");
  if (activePath === "/dashboard/concierge/profile" && (!tab || (profileTabs && !profileTabs.includes(tab)))) {
    params.set("tab", "overview");
  }
  return items
    .map((item, index) => {
      const [base, search = ""] = item.path.split("?");
      const required = new URLSearchParams(search);
      const matches = activePath === base || (base !== "/dashboard/concierge" && activePath.startsWith(`${base}/`));
      const matchesQuery = [...required].every(([key, value]) => params.get(key) === value);
      return { ...item, index, score: matches && matchesQuery ? base.length + required.size * 1000 : -1 };
    })
    .filter(item => item.score >= 0)
    .sort((a, b) => b.score - a.score || a.index - b.index)[0]?.label;
}
