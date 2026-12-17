import type { Management } from "./ownerCockpit.types";

type Evidence = { drafts: number; missions: number; arrivals: number; management: Management };
export function buildDeterministicSuggestions({ drafts, missions, arrivals, management }: Evidence) {
  const hints = [];
  if (missions) hints.push({
    text: `${missions} intervention(s) à organiser. ${management === "full_delegation" ? "Vérifiez la prise en charge avec votre partenaire." : "Vérifiez les dates et les intervenants."}`,
    href: "/dashboard/owner/missions/overview", label: "Examiner les missions",
  });
  if (arrivals) hints.push({ text: `${arrivals} arrivée(s) dans les sept prochains jours. Vérifiez la préparation du logement.`,
    href: "/dashboard/owner/planning", label: "Voir le planning" });
  if (drafts) hints.push({ text: `${drafts} fiche(s) en brouillon. Complétez les informations manquantes avant la mise en service.`,
    href: "/dashboard/owner/logements", label: "Revoir les fiches" });
  return hints;
}
