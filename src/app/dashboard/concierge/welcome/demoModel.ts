import { welcomeDraft, type WelcomeDraft, type WelcomeStatus } from "../../../../server/welcome/model.ts";

export const demoHomes = [
  { id: 1, name: "Les Terrasses du Pin", cover: "/images/generated/concierge-cards/planetls-concierge-card-exterieur.png" },
  { id: 2, name: "L’Atelier des Dunes", cover: "/images/generated/concierge-cards/planetls-concierge-card-accueil.png" },
];
export const demoSections = [
  { kind: "welcome", label: "Bienvenue" }, { kind: "arrival", label: "Arrivée" },
  { kind: "amenities", label: "Équipements" }, { kind: "checkout", label: "Fin de séjour" },
];
export const statusLabels = { draft: "Brouillon", published: "Publié", unpublished: "Dépublié", archived: "Archivé" };
export type DemoBook = {
  id: string; housingId: number; status: WelcomeStatus; updatedAt: string;
  hasUnpublishedChanges: boolean; draft: WelcomeDraft;
};
export type DemoScenario = "standard" | "vide" | "erreur" | "sans-logement" | "depublie";

export function makeDemoDraft(title: string, englishTitle: string, primaryColor: string, kinds: string[]) {
  const en = englishTitle.trim();
  return welcomeDraft.safeParse({
    title: { fr: title, ...(en ? { en } : {}) },
    languages: en ? ["fr", "en"] : ["fr"], defaultLanguage: "fr",
    theme: { primaryColor, photoAssetIds: [] },
    sections: demoSections.filter(section => kinds.includes(section.kind)).map(section => ({
      id: crypto.randomUUID(), kind: section.kind,
      title: { fr: section.label }, body: { fr: "Contenu à compléter." },
    })),
  });
}

export function createDemoBook(books: DemoBook[], homes: typeof demoHomes, housingId: number, draft: WelcomeDraft): DemoBook | null {
  if (!homes.some(home => home.id === housingId) || books.some(book => book.status !== "archived")) return null;
  const validated = welcomeDraft.safeParse(draft);
  if (!validated.success) return null;
  return { id: crypto.randomUUID(), housingId, status: "draft", updatedAt: new Date().toISOString(),
    hasUnpublishedChanges: false, draft: validated.data };
}

export function filterDemoBooks(books: DemoBook[], query: string, status: WelcomeStatus | "all") {
  const normalize = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const needle = normalize(query.trim());
  return books.filter(book => (status === "all" || book.status === status) &&
    normalize([book.draft.title.fr, book.draft.title.en, demoHomes.find(home => home.id === book.housingId)?.name].join(" ")).includes(needle));
}

export function loadDemoBooks(scenario: DemoScenario): DemoBook[] {
  if (scenario === "erreur") throw new Error("Chargement de démonstration indisponible.");
  if (scenario === "vide" || scenario === "sans-logement") return [];
  const draft = makeDemoDraft("Bienvenue aux Terrasses du Pin", "Welcome to Pine Terraces", "#77512d", ["welcome", "checkout"]);
  const archived = makeDemoDraft("Séjour à l’Atelier des Dunes", "", "#435d56", ["arrival"]);
  if (!draft.success || !archived.success) throw new Error("Jeu de démonstration invalide.");
  return [
    { id: "terrasses", housingId: 1, status: scenario === "depublie" ? "unpublished" : "published", updatedAt: "2026-12-03T10:00:00Z",
      hasUnpublishedChanges: scenario !== "depublie", draft: draft.data },
    { id: "dunes", housingId: 2, status: "archived", updatedAt: "2026-11-28T10:00:00Z", hasUnpublishedChanges: false, draft: archived.data },
  ];
}
