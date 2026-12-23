"use client";

import { useSession } from "next-auth/react";
import { useLocalPreference } from "../../../features/shared/useLocalPreference";
import { conciergeKey } from "./conciergePreferences";
import { parseConciergeDashboardPreferences, type ConciergeDashboardPreferences } from "./dashboardModes";

export function useConciergePreferences(enabled = true) {
  const { data, status } = useSession();
  const sessionAccount = data?.user?.id;
  const account = enabled && status === "authenticated" && typeof sessionAccount === "string" && sessionAccount.trim()
    ? sessionAccount : null;
  const [raw, save] = useLocalPreference(conciergeKey(account, "dashboard"));
  const preferences = parseConciergeDashboardPreferences(raw, "standard");
  function updatePreference<K extends keyof ConciergeDashboardPreferences>(key: K, value: ConciergeDashboardPreferences[K]) {
    save(JSON.stringify({ ...preferences, [key]: value }));
  }
  return { account, preferences, updatePreference };
}
