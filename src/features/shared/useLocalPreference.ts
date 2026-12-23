"use client";

import { useCallback, useSyncExternalStore } from "react";

// Le stockage peut être bloqué ou saturé. Conserver alors le choix pour cet onglet.
const memory = new Map<string, string>();
const changed = "planetls:preference";
const noSubscription = () => () => {};

function subscribe(notify: () => void) {
  window.addEventListener(changed, notify);
  window.addEventListener("storage", notify);
  return () => {
    window.removeEventListener(changed, notify);
    window.removeEventListener("storage", notify);
  };
}
const serverValue = () => null;

export function readLocalPreference(key: string | null) {
  if (!key) return null;
  try { return memory.get(key) ?? window.localStorage.getItem(key); }
  catch { return memory.get(key) ?? null; }
}

export function saveLocalPreference(key: string | null, next: string) {
  if (!key || typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, next);
    memory.delete(key);
  } catch { memory.set(key, next); }
  window.dispatchEvent(new Event(changed));
}

export function useLocalPreference(key: string | null) {
  const value = useSyncExternalStore(key ? subscribe : noSubscription, () => readLocalPreference(key), serverValue);
  const save = useCallback((next: string) => saveLocalPreference(key, next), [key]);
  return [value, save] as const;
}
