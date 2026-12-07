import "server-only";

import { createHash, randomBytes, randomUUID } from "node:crypto";
import { collaborationLifecycle, type CollaborationLifecycleRow } from "../../app/api/_shared/collaborationLifecycle.ts";
import { extractHousingAccessProfileIds, resolveHousingAccessRole } from "../../types/housing.ts";
import {
  canPublishWelcome, projectPublishedWelcome, welcomeDraft, welcomeHousingId, welcomeId, welcomeLanguage,
  welcomePrivateDraft, type WelcomeBook, type WelcomeDraft, type WelcomePrivateDraft,
} from "./model.ts";
import { resolveWelcomeRights, WELCOME_INITIAL_BOOK_LIMIT, type WelcomeCoverage } from "./rights.ts";

type Collaboration = CollaborationLifecycleRow & {
  id: string;
  housingId: number;
  ownerProfileId: string;
  conciergeProfileId: string;
  startsOn: string | null;
};
type HousingAuthority = {
  principal: { id: string; role: string; status: string };
  housing: { id: number; proprietaire: unknown };
  // Verified business provenance. A mutable alias in housing.proprietaire alone is insufficient.
  confirmedOwnerProfileId: string;
  // Only an assignment corroborated by the server, e.g. by the accepted contract.
  collaboration: Collaboration | null;
};
type Revision = { content: WelcomeDraft; privateContent: WelcomePrivateDraft };
type SharedWelcome = ReturnType<typeof projectPublishedWelcome> & { hidePlanetlsBranding?: true };

export interface WelcomeTransaction {
  readAuthority(principalId: string, housingId: number): Promise<HousingAuthority | null>;
  /** Optional until a qualified subscription/coverage source exists. No browser input. */
  readActiveCoverages?(editorProfileId: string, housingId: number, at: Date): Promise<readonly WelcomeCoverage[]>;
  readBookForTenant(id: string, tenantProfileId: string): Promise<WelcomeBook | null>;
  listBooksForTenant(tenantProfileId: string): Promise<WelcomeBook[]>;
  countNonArchivedBooks(tenantProfileId: string): Promise<number>;
  insertBook(book: WelcomeBook): Promise<void>;
  updateBook(book: WelcomeBook): Promise<void>;
  insertRevision(bookId: string, version: number, revision: Revision, createdAt: string): Promise<void>;
  readRevision(bookId: string, version: number): Promise<Revision | null>;
  readPublicRevision(bookId: string, version: number): Promise<WelcomeDraft | null>;
  revokeLinks(bookId: string, revokedAt: string): Promise<void>;
  insertLink(bookId: string, tokenDigest: string, createdAt: string): Promise<void>;
  /** One snapshot must join an unrevoked digest, a published book and its published public revision. */
  readPublishedByDigest(tokenDigest: string): Promise<{ book: WelcomeBook; content: WelcomeDraft } | null>;
}

export interface WelcomeRepository {
  /**
   * Atomic, serializable work including authorization reads and quota checks.
   * Adapter retries conflicts from the start or reports a conflict. It must
   * never return a result before commit, or cache a public lookup.
   */
  transaction<T>(work: (tx: WelcomeTransaction) => Promise<T>): Promise<T>;
}

export class WelcomeError extends Error {
  constructor(readonly code: "forbidden" | "not_found" | "invalid" | "conflict" | "quota" | "offer_required") {
    super({
      forbidden: "Accès au logement refusé.",
      not_found: "Livret introuvable.",
      invalid: "Données du livret invalides.",
      conflict: "Le livret a changé ou cette transition est indisponible.",
      quota: "La limite de livrets est atteinte.",
      offer_required: "Le retrait de la mention PlanetLS exige Welcome Pro sur ce logement.",
    }[code]);
  }
}

function parseRevision(content: unknown, privateContent: unknown): Revision {
  const draft = welcomeDraft.safeParse(content);
  const confidential = welcomePrivateDraft.safeParse(privateContent);
  if (!draft.success || !confidential.success) throw new WelcomeError("invalid");
  const sections = [...draft.data.sections, ...confidential.data.sections];
  if (new Set(sections.map(item => item.id)).size !== sections.length
    || confidential.data.sections.some(section => [section.title, section.body].some(field =>
      !field[draft.data.defaultLanguage] || Object.keys(field).some(language =>
        !draft.data.languages.some(enabled => enabled === language))))
    || confidential.data.photoAssetIds.some(id => draft.data.theme.photoAssetIds.includes(id) || id === draft.data.theme.logoAssetId)) {
    throw new WelcomeError("invalid");
  }
  return { content: draft.data, privateContent: confidential.data };
}

function digest(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function createWelcomeService(repository: WelcomeRepository, clock = () => new Date()) {
  async function scope(tx: WelcomeTransaction, principalId: string, housingId: number, now: Date) {
    const data = await tx.readAuthority(principalId, housingId);
    if (!data || data.principal.id !== principalId || data.principal.status !== "active" || data.housing.id !== housingId) return null;
    const { ownerId } = extractHousingAccessProfileIds(data.housing.proprietaire);
    if (!ownerId || ownerId !== data.confirmedOwnerProfileId || !welcomeId.safeParse(ownerId).success) return null;
    const role = resolveHousingAccessRole(data.principal.role);
    if (role === "owner" && principalId === ownerId) return { ownerProfileId: ownerId, collaborationId: null, role };
    const collaboration = data.collaboration;
    if (role !== "concierge" || !collaboration || !welcomeId.safeParse(collaboration.id).success ||
        collaboration.housingId !== housingId || collaboration.ownerProfileId !== ownerId ||
        collaboration.conciergeProfileId !== principalId) return null;
    const today = now.toISOString().slice(0, 10);
    const validDate = (date: string | null | undefined) => date == null ||
      (/^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date)) &&
        new Date(date).toISOString().slice(0, 10) === date);
    if (!validDate(collaboration.startsOn) || !validDate(collaboration.ends_on) ||
        (collaboration.startsOn && collaboration.startsOn > today) ||
        (collaboration.ends_on && collaboration.ends_on < today) ||
        !collaborationLifecycle(collaboration, now).canCreateInterventions) return null;
    return { ownerProfileId: ownerId, collaborationId: collaboration.id, role };
  }

  async function currentScope(tx: WelcomeTransaction, book: WelcomeBook, now: Date) {
    const authorized = await scope(tx, book.tenantProfileId, book.housingId, now);
    return authorized?.ownerProfileId === book.ownerProfileId && authorized.collaborationId === book.collaborationId
      ? authorized
      : null;
  }

  async function rights(tx: WelcomeTransaction, role: string, editorProfileId: string, housingId: number, now: Date) {
    const coverages = await tx.readActiveCoverages?.(editorProfileId, housingId, now) ?? [];
    const result = resolveWelcomeRights({ role, editorProfileId, housingId }, coverages, now);
    if (!result) throw new WelcomeError("forbidden");
    return result;
  }

  async function requireThemeRights(tx: WelcomeTransaction, draft: WelcomeDraft, role: string, actor: string, housingId: number, now: Date) {
    if (draft.theme.hidePlanetlsBranding && !(await rights(tx, role, actor, housingId, now)).canHidePlanetlsBranding) {
      throw new WelcomeError("offer_required");
    }
  }

  async function managed(tx: WelcomeTransaction, actor: string, id: string, now: Date) {
    if (!welcomeId.safeParse(actor).success || !welcomeId.safeParse(id).success) throw new WelcomeError("not_found");
    const book = await tx.readBookForTenant(id, actor);
    const authorized = book?.id === id && book.tenantProfileId === actor ? await currentScope(tx, book, now) : null;
    if (!book || !authorized) throw new WelcomeError("not_found");
    return { book, role: authorized.role };
  }

  return {
    list(actor: string) {
      if (!welcomeId.safeParse(actor).success) throw new WelcomeError("forbidden");
      return repository.transaction(async tx => {
        const authorized = [];
        for (const book of await tx.listBooksForTenant(actor)) {
          if (book.tenantProfileId !== actor || !(await currentScope(tx, book, clock()))) continue;
          const revision = welcomeDraft.safeParse(await tx.readPublicRevision(book.id, book.draftVersion));
          if (revision.success) authorized.push({ book, draft: revision.data });
        }
        return authorized;
      });
    },
    /** actor is supplied by the future authenticated server entry point. */
    async create(actor: string, housingId: number, content: unknown, privateContent: unknown) {
      if (!welcomeHousingId.safeParse(housingId).success || !welcomeId.safeParse(actor).success) throw new WelcomeError("invalid");
      const revision = parseRevision(content, privateContent);
      return repository.transaction(async tx => {
        const now = clock();
        const authorized = await scope(tx, actor, housingId, now);
        if (!authorized) throw new WelcomeError("forbidden");
        await requireThemeRights(tx, revision.content, authorized.role, actor, housingId, now);
        if (await tx.countNonArchivedBooks(actor) >= WELCOME_INITIAL_BOOK_LIMIT) throw new WelcomeError("quota");
        const time = now.toISOString();
        const book: WelcomeBook = {
          ownerProfileId: authorized.ownerProfileId, collaborationId: authorized.collaborationId,
          id: randomUUID(), housingId, tenantProfileId: actor, status: "draft",
          draftVersion: 1, publishedVersion: null, createdAt: time, updatedAt: time,
        };
        await tx.insertBook(book);
        await tx.insertRevision(book.id, 1, revision, time);
        return book;
      });
    },

    readDraft(actor: string, id: string) {
      return repository.transaction(async tx => {
        const now = clock();
        const { book, role } = await managed(tx, actor, id, now);
        const revision = await tx.readRevision(id, book.draftVersion);
        if (!revision) throw new WelcomeError("conflict");
        return { book, revision, rights: await rights(tx, role, actor, book.housingId, now) };
      });
    },

    async saveDraft(actor: string, id: string, expectedVersion: number, content: unknown, privateContent: unknown) {
      const revision = parseRevision(content, privateContent);
      return repository.transaction(async tx => {
        const now = clock();
        const { book, role } = await managed(tx, actor, id, now);
        if (book.status === "archived" || book.draftVersion !== expectedVersion) throw new WelcomeError("conflict");
        await requireThemeRights(tx, revision.content, role, actor, book.housingId, now);
        const updated = { ...book, draftVersion: book.draftVersion + 1, updatedAt: now.toISOString() };
        await tx.insertRevision(id, updated.draftVersion, revision, updated.updatedAt);
        await tx.updateBook(updated);
        return updated;
      });
    },

    transition(actor: string, id: string, action: "publish" | "unpublish" | "archive", expectedVersion: number) {
      return repository.transaction(async tx => {
        const now = clock();
        const { book, role } = await managed(tx, actor, id, now);
        if (book.status === "archived" || book.draftVersion !== expectedVersion) throw new WelcomeError("conflict");
        const updated = { ...book, updatedAt: now.toISOString() };
        switch (action) {
          case "publish": {
            const draft = welcomeDraft.safeParse(await tx.readPublicRevision(id, expectedVersion));
            if (!draft.success || !canPublishWelcome(draft.data)) throw new WelcomeError("invalid");
            await requireThemeRights(tx, draft.data, role, actor, book.housingId, now);
            updated.status = "published";
            updated.publishedVersion = expectedVersion;
            break;
          }
          case "unpublish":
          case "archive":
            if (action === "unpublish" && book.status !== "published") throw new WelcomeError("conflict");
            updated.status = action === "archive" ? "archived" : "unpublished";
            updated.publishedVersion = null;
            await tx.revokeLinks(id, updated.updatedAt);
            break;
          default:
            throw new WelcomeError("invalid");
        }
        await tx.updateBook(updated);
        return updated;
      });
    },

    rotateLink(actor: string, id: string) {
      return repository.transaction(async tx => {
        const now = clock();
        const { book } = await managed(tx, actor, id, now);
        if (book.status !== "published") throw new WelcomeError("conflict");
        const token = randomBytes(32).toString("base64url");
        await tx.revokeLinks(id, now.toISOString());
        await tx.insertLink(id, digest(token), now.toISOString());
        return token;
      });
    },

    revokeLink(actor: string, id: string) {
      return repository.transaction(async tx => {
        const now = clock();
        await managed(tx, actor, id, now);
        await tx.revokeLinks(id, now.toISOString());
      });
    },

    async readShared(token: string, requestedLanguage?: unknown): Promise<SharedWelcome | null> {
      if (typeof token !== "string" || !/^[\w-]{43}$/.test(token)) return null;
      const language = welcomeLanguage.safeParse(requestedLanguage);
      return repository.transaction(async tx => {
        const result = await tx.readPublishedByDigest(digest(token));
        if (!result || result.book.status !== "published" || result.book.publishedVersion === null) return null;
        const now = clock();
        const authorized = await currentScope(tx, result.book, now);
        if (!authorized) return null;
        const content = welcomeDraft.safeParse(result.content);
        if (!content.success || !canPublishWelcome(content.data)) return null;
        const projection = projectPublishedWelcome(content.data, language.success ? language.data : undefined);
        const { tenantProfileId, housingId } = result.book;
        if (content.data.theme.hidePlanetlsBranding &&
            (await rights(tx, authorized.role, tenantProfileId, housingId, now)).canHidePlanetlsBranding) {
          return { ...projection, hidePlanetlsBranding: true as const };
        }
        return projection;
      });
    },
  };
}
