import type { OwnerOnboardingManagementMode } from "@/features/owner-preferences/profilePreferences";
import type { useOwnerDashboardData } from "@/app/dashboard/owner/useOwnerDashboardData";

export type DashboardData = ReturnType<typeof useOwnerDashboardData>;
export type Management = OwnerOnboardingManagementMode | "unknown";
export const modes = { simple: "Simplifié", standard: "Standard", expert: "Expert" };
export type Mode = keyof typeof modes;
export const widgets = {
  calendar: "Calendrier et collaborations",
  exchanges: "Interventions et échanges",
  portfolio: "Mes logements",
  finance: "Factures et performances",
  comparison: "Comparaison et RSE",
  documents: "Documents et Welcome",
  network: "Préférences et réseau",
  tools: "Conseils, raccourcis et mémo",
};
export type Widget = keyof typeof widgets;
export type Preferences = { mode: Mode; order: Widget[]; hidden: Widget[]; housing: string };
export function available(mode: Mode): Widget[] {
  return (Object.keys(widgets) as Widget[]).filter(id =>
    mode === "simple" ? id === "portfolio" : id !== "comparison" || mode === "expert");
}
export function normalizePreferences(raw: unknown, management: Management, housingIds: string[]): Preferences {
  const value = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
  const mode = typeof value.mode === "string" && Object.hasOwn(modes, value.mode) ? value.mode as Mode : "standard";
  const valid = (list: unknown): Widget[] => Array.isArray(list)
    ? [...new Set(list.filter((key): key is Widget => typeof key === "string" && Object.hasOwn(widgets, key)))] : [];
  const defaults = available("expert");
  if (management === "full_delegation") defaults.unshift("calendar", "portfolio");
  return {
    mode,
    order: valid([...valid(value.order), ...defaults]),
    hidden: valid(value.hidden).filter(id => id !== "portfolio"),
    housing: typeof value.housing === "string" && housingIds.includes(value.housing) ? value.housing : "",
  };
}
