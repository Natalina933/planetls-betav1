import { useState } from "react";
import { normalizePreferences, type Management, type Preferences } from "./ownerCockpit.types";

// The owning component is keyed by account and management mode.
export function useOwnerCockpitPreferences(userId: string, management: Management, ids: string[]) {
  const key = "planetls:owner-cockpit:v1:" + encodeURIComponent(userId) + ":" + management;
  // Mounted only after the authenticated client has finished loading its homes.
  const [state, setState] = useState(() => {
    try {
      const raw = JSON.parse(localStorage.getItem(key) ?? "null");
      return { value: normalizePreferences(raw, management, ids), failed: false };
    } catch {
      return { value: normalizePreferences(null, management, ids), failed: true };
    }
  });
  const prefs = normalizePreferences(state.value, management, ids);
  function update(patch: Partial<Preferences> | null) {
    const next = normalizePreferences(patch ? { ...prefs, ...patch } : null, management, ids);
    try {
      if (patch) localStorage.setItem(key, JSON.stringify(next));
      else localStorage.removeItem(key);
      setState({ value: next, failed: false });
    } catch { setState({ value: next, failed: true }); }
  }
  return { prefs, update, failed: state.failed };
}
export type CockpitControls = ReturnType<typeof useOwnerCockpitPreferences>;
