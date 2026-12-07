import { resolveHousingAccessRole } from "../../types/housing.ts";

const includedOffers = {
  owner_pro: "owner",
  concierge_pro: "concierge",
  concierge_business: "concierge",
} as const;

export const WELCOME_INITIAL_BOOK_LIMIT = 1;

/** Snapshot produced by a trusted server source within the Welcome transaction. */
export type WelcomeCoverage = {
  offer: keyof typeof includedOffers | "welcome_pro";
  editorProfileId: string;
  housingId: number;
  activeFrom: string;
  activeUntil: string;
};

export type WelcomeRights = {
  plan: "free" | "pro";
  canCustomizeAppearance: true;
  canHidePlanetlsBranding: boolean;
};

/** scope comes from the existing housing authority check, independently of billing. */
export function resolveWelcomeRights(
  scope: { role: string; editorProfileId: string; housingId: number } | null,
  coverages: readonly WelcomeCoverage[],
  now: Date,
): WelcomeRights | null {
  if (!scope) return null;
  const role = resolveHousingAccessRole(scope.role);
  if (role !== "owner" && role !== "concierge") return null;
  const at = now.getTime();
  const covered = coverages.some(coverage => {
    if (coverage.editorProfileId !== scope.editorProfileId || coverage.housingId !== scope.housingId) return false;
    if (coverage.offer !== "welcome_pro" && includedOffers[coverage.offer] !== role) return false;
    return Date.parse(coverage.activeFrom) <= at && at < Date.parse(coverage.activeUntil);
  });
  return { plan: covered ? "pro" : "free", canCustomizeAppearance: true, canHidePlanetlsBranding: covered };
}
