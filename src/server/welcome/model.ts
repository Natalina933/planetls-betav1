import { z } from "zod";

export const welcomeId = z.uuid();
export const welcomeHousingId = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
export const welcomeLanguage = z.enum(["fr", "en"]);
export type WelcomeLanguage = z.infer<typeof welcomeLanguage>;
export type WelcomeStatus = "draft" | "published" | "unpublished" | "archived";

const localized = (max: number) => z.strictObject({
  fr: z.string().trim().min(1).max(max).optional(),
  en: z.string().trim().min(1).max(max).optional(),
});
const section = z.strictObject({
  id: welcomeId,
  kind: z.string().regex(/^[a-z][a-z0-9_]{0,47}$/),
  title: localized(120),
  body: localized(4000),
});

export const welcomeDraft = z.strictObject({
  languages: z.array(welcomeLanguage).min(1).max(2),
  defaultLanguage: welcomeLanguage,
  title: localized(120),
  theme: z.strictObject({
    primaryColor: z.string().regex(/^#[0-9a-f]{6}$/i),
    logoAssetId: welcomeId.optional(),
    photoAssetIds: z.array(welcomeId).max(20),
    hidePlanetlsBranding: z.boolean().optional(),
  }),
  sections: z.array(section).max(40),
}).superRefine((draft, ctx) => {
  const { languages, defaultLanguage, title, sections } = draft;
  if (new Set(languages).size !== languages.length || !languages.includes(defaultLanguage)) {
    ctx.addIssue({ code: "custom", path: ["languages"], message: "Vérifiez les langues du livret." });
  }
  if (new Set(sections.map(item => item.id)).size !== sections.length) {
    ctx.addIssue({ code: "custom", path: ["sections"], message: "Chaque rubrique doit avoir son propre identifiant." });
  }
  const fields = [title, ...sections.flatMap(item => [item.title, item.body])];
  if (fields.some(value => !value[defaultLanguage] || Object.keys(value).some(key => !languages.includes(key as WelcomeLanguage)))) {
    ctx.addIssue({ code: "custom", path: ["defaultLanguage"], message: "Renseignez le contenu dans la langue principale et utilisez les langues déclarées." });
  }
});

export const welcomePrivateDraft = z.strictObject({
  sections: z.array(section).max(40),
  photoAssetIds: z.array(welcomeId).max(20),
});

export type WelcomeDraft = z.infer<typeof welcomeDraft>;
export type WelcomePrivateDraft = z.infer<typeof welcomePrivateDraft>;

export type WelcomeBook = {
  id: string;
  housingId: number;
  ownerProfileId: string;
  tenantProfileId: string;
  collaborationId: string | null;
  status: WelcomeStatus;
  draftVersion: number;
  publishedVersion: number | null;
  createdAt: string;
  updatedAt: string;
};

// La rubrique peut être ajoutée ou réordonnée dans le brouillon. Une nouvelle
// famille publique doit faire l’objet d’une décision explicite de publication.
const PUBLIC_KINDS = new Set([
  "welcome", "housing", "arrival", "departure", "house_rules", "amenities",
  "appliances", "wifi", "parking", "waste", "useful_contacts", "emergency",
  "shops", "restaurants", "activities", "services", "report_issue", "checkout", "review", "custom",
]);
const PRIVATE_TEXT = /\b(?:mot\s+de\s+passe|password|digicode|bo[iî]te\s+[àa]\s+cl[eé]s|code\s+(?:d['’]\s*)?(?:acc[eè]s|porte|entr[eé]e)|pin)\b|[\w.%+-]+@[\w.-]+\.[a-z]{2,}|(?:\d[\s().+-]*){7,}|\b\d{4,6}\b/iu;

export function canPublishWelcome(draft: WelcomeDraft) {
  const fields = [draft.title, ...draft.sections.flatMap(item => [item.title, item.body])];
  return draft.sections.length > 0
    && draft.sections.every(item => PUBLIC_KINDS.has(item.kind))
    && fields.every(field => draft.languages.every(language => {
      const value = field[language];
      return value && !PRIVATE_TEXT.test(value.normalize("NFKC").replace(/\p{Cf}/gu, ""));
    }));
}

export function projectPublishedWelcome(draft: WelcomeDraft, requestedLanguage: WelcomeLanguage | undefined) {
  const language = requestedLanguage && draft.languages.includes(requestedLanguage) ? requestedLanguage : draft.defaultLanguage;
  return {
    language,
    languages: [...draft.languages],
    title: draft.title[language]!,
    primaryColor: draft.theme.primaryColor,
    sections: draft.sections.map(section => ({
      kind: section.kind,
      title: section.title[language]!,
      body: section.body[language]!,
    })),
  };
}
