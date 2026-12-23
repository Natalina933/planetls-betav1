export const displayModes = { simple: "Simplifié", standard: "Standard", expert: "Expert" } as const;
export type DisplayMode = keyof typeof displayModes;
export const displayModeOptions = Object.keys(displayModes) as DisplayMode[];

export function normalizeDisplayMode(value: unknown, fallback: DisplayMode = "standard"): DisplayMode {
  if (value === "essential") return "simple";
  return value === "simple" || value === "standard" || value === "expert" ? value : fallback;
}

export function preferenceKey(space: string, account: string, preference: string) {
  return `planetls:${space}:${encodeURIComponent(account)}:${preference}`;
}
