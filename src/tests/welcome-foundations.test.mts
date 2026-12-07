import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import ts from "typescript";
import type * as Service from "../server/welcome/service.ts";
import type { WelcomeBook } from "../server/welcome/model.ts";
import { resolveWelcomeRights, type WelcomeCoverage } from "../server/welcome/rights.ts";

const serviceUrl = new URL("../server/welcome/service.ts", import.meta.url);
const requireModule = createRequire(serviceUrl);
const exports = {} as typeof Service;
new Function("require", "exports", ts.transpileModule(readFileSync(serviceUrl, "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText)((name: string) => name === "server-only" ? {} : requireModule(name), exports);

const owner = randomUUID();
const concierge = randomUUID();
const stranger = randomUUID();
const collaboration = randomUUID();
const asset = randomUUID();
const logo = randomUUID();
const sectionId = randomUUID();
const defaultDraft = {
  title: { fr: "Bienvenue à la maison", en: "Welcome home" },
  languages: ["fr", "en"],
  defaultLanguage: "fr",
  theme: { primaryColor: "#123456", logoAssetId: logo, photoAssetIds: [asset] },
  sections: [
    { id: sectionId, kind: "welcome", title: { fr: "Bienvenue", en: "Welcome" }, body: { fr: "Bon séjour !", en: "Enjoy your stay!" } },
    { id: randomUUID(), kind: "checkout", title: { fr: "Départ", en: "Departure" }, body: { fr: "Fermez les fenêtres.", en: "Close the windows." } },
  ],
};
const confidential = {
  photoAssetIds: [randomUUID()],
  sections: [{
    id: randomUUID(), kind: "access_codes", title: { fr: "Accès" },
    body: { fr: "Code de la boîte à clés : 4578" },
  }],
};

type Tx = Service.WelcomeTransaction;
type Revision = Parameters<Tx["insertRevision"]>[2];
type Authority = NonNullable<Awaited<ReturnType<Tx["readAuthority"]>>>;
type Link = { id: string; revoked: boolean };

function fixture() {
  let state = { books: new Map<string, WelcomeBook>(), revisions: new Map<string, Revision>(), links: new Map<string, Link>() };
  let pending = Promise.resolve();
  let status = "active";
  let ownerProof = owner;
  let now = new Date("2026-12-04T10:00:00Z");
  let failRevision = false;
  let privateReads = 0;
  let concealTenantMistake = false;
  let coverages: WelcomeCoverage[] = [];
  const assignment: NonNullable<Authority["collaboration"]> = {
    id: collaboration, housingId: 7, ownerProfileId: owner, conciergeProfileId: concierge,
    status: "active", startsOn: "2026-12-01", ends_on: null,
  };
  const repository: Service.WelcomeRepository = {
    transaction(work) {
      const operation = pending.then(async () => {
        const next = structuredClone(state);
        const key = (id: string, version: number) => `${id}:${version}`;
        const tx: Tx = {
          async readAuthority(actor, housingId) {
            if (housingId !== 7 && housingId !== 8) return null;
            return {
              principal: { id: actor, role: actor === owner ? "owner" : "concierge", status },
              housing: { id: housingId, proprietaire: { owner_profile_id: owner, manager_profile_id: stranger } },
              confirmedOwnerProfileId: ownerProof,
              collaboration: assignment,
            };
          },
          async readActiveCoverages() { return coverages; }, // Return over-broad rows to exercise scoped resolution.
          async readBookForTenant(id, actor) {
            const book = next.books.get(id);
            return book && (concealTenantMistake || book.tenantProfileId === actor) ? book : null;
          },
          async countNonArchivedBooks(actor) {
            return [...next.books.values()].filter(book => book.tenantProfileId === actor && book.status !== "archived").length;
          },
          async listBooksForTenant(actor) {
            return [...next.books.values()].filter(book => book.tenantProfileId === actor);
          },
          async insertBook(book) { next.books.set(book.id, book); },
          async updateBook(book) { next.books.set(book.id, book); },
          async insertRevision(id, version, revision) {
            if (failRevision) throw new Error("Échec du stockage");
            assert.ok(!next.revisions.has(key(id, version)));
            next.revisions.set(key(id, version), revision);
          },
          async readRevision(id, version) {
            privateReads++;
            return next.revisions.get(key(id, version)) ?? null;
          },
          async readPublicRevision(id, version) { return next.revisions.get(key(id, version))?.content ?? null; },
          async revokeLinks(id) {
            for (const link of next.links.values()) if (link.id === id) link.revoked = true;
          },
          async insertLink(id, tokenDigest) { next.links.set(tokenDigest, { id, revoked: false }); },
          async readPublishedByDigest(tokenDigest) {
            const link = next.links.get(tokenDigest);
            const book = link && !link.revoked ? next.books.get(link.id) : null;
            const content = book?.publishedVersion ? next.revisions.get(key(book.id, book.publishedVersion))?.content : null;
            return book && content ? { book, content } : null;
          },
        };
        const value = await work(tx);
        state = structuredClone(next);
        return value;
      });
      pending = operation.then(() => {}, () => {});
      return operation;
    },
  };
  return {
    service: exports.createWelcomeService(repository, () => now), assignment,
    state: () => state, privateReads: () => privateReads,
    failRevision: () => { failRevision = true; },
    enableMisScopedRead: () => { concealTenantMistake = true; },
    suspend: () => { status = "suspended"; },
    loseOwnerProof: () => { ownerProof = stranger; },
    setTime: (value: string) => { now = new Date(value); },
    setCoverages: (value: WelcomeCoverage[]) => { coverages = value; },
  };
}

const includedCoverage: WelcomeCoverage = {
  editorProfileId: concierge,
  housingId: 7,
  offer: "concierge_pro",
  activeFrom: "2026-12-01T00:00:00Z",
  activeUntil: "2027-01-01T00:00:00Z",
};

test("droits indépendants du rôle Pro, couverture exacte et période active", () => {
  const now = new Date("2026-12-04T10:00:00Z");
  const scope = { editorProfileId: concierge, housingId: 7, role: "concierge_pro" };
  assert.equal(resolveWelcomeRights(scope, [], now)?.plan, "free");
  for (const role of ["admin", "super_admin", "provider", "artisan_pro"]) {
    assert.equal(resolveWelcomeRights({ ...scope, role }, [includedCoverage], now), null);
  }
  assert.equal(resolveWelcomeRights(null, [includedCoverage], now), null);
  assert.equal(resolveWelcomeRights(scope, [includedCoverage], now)?.plan, "pro");
  const ownerScope = { ...scope, editorProfileId: owner, role: "owner" };
  assert.equal(resolveWelcomeRights(ownerScope, [{ ...includedCoverage, editorProfileId: owner }], now)?.plan, "free");
  assert.equal(resolveWelcomeRights(ownerScope, [{ ...includedCoverage, editorProfileId: owner, offer: "owner_pro" }], now)?.plan, "pro");
  assert.equal(resolveWelcomeRights(scope, [{ ...includedCoverage, offer: "concierge_business" }], now)?.plan, "pro");
  assert.equal(resolveWelcomeRights(scope, [{ ...includedCoverage, offer: "welcome_pro" }], now)?.plan, "pro");
  for (const coverage of [
    { ...includedCoverage, housingId: 8 },
    { ...includedCoverage, editorProfileId: stranger },
    { ...includedCoverage, activeUntil: now.toISOString() },
    { ...includedCoverage, activeFrom: "2026-12-05T00:00:00Z" },
  ]) {
    assert.equal(resolveWelcomeRights(scope, [coverage], now)?.plan, "free");
  }
});

test("retrait de la mention validé sur le serveur et réévalué après fin de couverture", async () => {
  const f = fixture();
  const custom = { ...defaultDraft, theme: { ...defaultDraft.theme, hidePlanetlsBranding: true } };
  await assert.rejects(() => f.service.create(concierge, 7, custom, confidential), { code: "offer_required" });
  const book = await f.service.create(concierge, 7, defaultDraft, confidential);
  assert.equal((await f.service.readDraft(concierge, book.id)).rights.canHidePlanetlsBranding, false);
  await assert.rejects(() => f.service.saveDraft(concierge, book.id, 1, custom, confidential), { code: "offer_required" });

  f.setCoverages([includedCoverage, { ...includedCoverage, offer: "welcome_pro" }]);
  assert.equal((await f.service.readDraft(concierge, book.id)).rights.plan, "pro");
  await assert.rejects(() => f.service.readDraft(stranger, book.id), { code: "not_found" });
  const saved = await f.service.saveDraft(concierge, book.id, 1, custom, confidential);
  assert.equal(saved.draftVersion, 2);
  f.setCoverages([]);
  await assert.rejects(() => f.service.transition(concierge, book.id, "publish", 2), { code: "offer_required" });

  f.setCoverages([includedCoverage]);
  await f.service.transition(concierge, book.id, "publish", 2);
  const token = await f.service.rotateLink(concierge, book.id);
  assert.equal((await f.service.readShared(token))?.hidePlanetlsBranding, true);
  f.setTime(includedCoverage.activeUntil);
  const fallback = await f.service.readShared(token);
  assert.ok(fallback);
  assert.equal(fallback.hidePlanetlsBranding, undefined);
  assert.equal((await f.service.readDraft(concierge, book.id)).revision.content.theme.hidePlanetlsBranding, true);
});

test("création, contenu privé et quota atomique par profil éditeur", async () => {
  const { service, state } = fixture();
  const outcomes = await Promise.allSettled([
    service.create(owner, 7, defaultDraft, confidential),
    service.create(owner, 8, defaultDraft, confidential),
  ]);
  assert.equal(outcomes.filter(item => item.status === "fulfilled").length, 1);
  assert.ok(outcomes.some(item => item.status === "rejected" && item.reason.code === "quota"));
  const [book] = state().books.values();
  assert.equal(book.status, "draft");
  assert.equal(book.ownerProfileId, owner);
  assert.equal(book.publishedVersion, null);
  assert.deepEqual((await service.readDraft(owner, book.id)).revision.privateContent, confidential);
  assert.equal(await service.readShared("A".repeat(43)), null);
  await assert.rejects(() => service.rotateLink(owner, book.id), { code: "conflict" });
  await service.transition(owner, book.id, "archive", 1);
  assert.equal((await service.create(owner, 8, defaultDraft, confidential)).status, "draft");
});

test("refus des entrées invalides et rollback sur échec d’une révision", async () => {
  const f = fixture();
  for (const draft of [
    { ...defaultDraft, languages: ["fr", "fr"] },
    { ...defaultDraft, defaultLanguage: "es" },
    { ...defaultDraft, housingId: 8 },
    { ...defaultDraft, sections: [defaultDraft.sections[0], defaultDraft.sections[0]] },
    { ...defaultDraft, theme: { ...defaultDraft.theme, primaryColor: "javascript:" } },
  ]) await assert.rejects(() => f.service.create(owner, 7, draft, confidential), { code: "invalid" });
  await assert.rejects(() => f.service.create(owner, 0, defaultDraft, confidential), { code: "invalid" });
  await assert.rejects(() => f.service.create(owner, 7, defaultDraft, { ...confidential, photoAssetIds: [asset] }), { code: "invalid" });
  f.failRevision();
  await assert.rejects(() => f.service.create(owner, 7, defaultDraft, confidential), /stockage/);
  assert.equal(f.state().books.size, 0);
});

test("isolation du logement, du tenant et de la collaboration active", async () => {
  const f = fixture();
  await assert.rejects(() => f.service.create(stranger, 7, defaultDraft, confidential), { code: "forbidden" });
  await assert.rejects(() => f.service.create(concierge, 8, defaultDraft, confidential), { code: "forbidden" });
  const book = await f.service.create(concierge, 7, defaultDraft, confidential);
  assert.equal(book.collaborationId, collaboration);
  f.enableMisScopedRead();
  for (const actor of [stranger, owner]) {
    await assert.rejects(() => f.service.readDraft(actor, book.id), { code: "not_found" });
    await assert.rejects(() => f.service.transition(actor, book.id, "publish", 1), { code: "not_found" });
  }
  await f.service.transition(concierge, book.id, "publish", 1);
  const token = await f.service.rotateLink(concierge, book.id);
  f.assignment.status = "paused";
  assert.equal(await f.service.readShared(token), null);
  await assert.rejects(() => f.service.readDraft(concierge, book.id), { code: "not_found" });
  f.assignment.status = "active";
  f.assignment.startsOn = "2026-12-10";
  assert.equal(await f.service.readShared(token), null);
  f.setTime("2026-12-10T12:00:00Z");
  assert.ok(await f.service.readShared(token));
  f.suspend();
  assert.equal(await f.service.readShared(token), null);
});

test("une relation propriétaire non corroborée ne permet ni édition ni lecture publique", async () => {
  const f = fixture();
  const book = await f.service.create(owner, 7, defaultDraft, confidential);
  await f.service.transition(owner, book.id, "publish", 1);
  const token = await f.service.rotateLink(owner, book.id);
  f.loseOwnerProof();
  await assert.rejects(() => f.service.create(owner, 8, defaultDraft, confidential), { code: "forbidden" });
  await assert.rejects(() => f.service.readDraft(owner, book.id), { code: "not_found" });
  assert.equal(await f.service.readShared(token), null);
});

test("publication explicite, ordre, choix de langue et révision publiée indépendante", async () => {
  const f = fixture();
  const book = await f.service.create(concierge, 7, defaultDraft, confidential);
  await f.service.transition(concierge, book.id, "publish", 1);
  const token = await f.service.rotateLink(concierge, book.id);
  const expected = {
    language: "en", languages: ["fr", "en"], title: "Welcome home", primaryColor: "#123456",
    sections: [
      { kind: "welcome", title: "Welcome", body: "Enjoy your stay!" },
      { kind: "checkout", title: "Departure", body: "Close the windows." },
    ],
  };
  assert.deepEqual(await f.service.readShared(token, "en"), expected);
  assert.equal((await f.service.readShared(token, "de"))?.language, "fr");
  assert.equal(f.privateReads(), 0);
  assert.deepEqual([...f.state().links.keys()], [createHash("sha256").update(token).digest("hex")]);
  const reversed = { ...defaultDraft, sections: [...defaultDraft.sections].reverse() };
  await f.service.saveDraft(concierge, book.id, 1, reversed, confidential);
  assert.deepEqual(await f.service.readShared(token, "en"), expected);
  await assert.rejects(() => f.service.saveDraft(concierge, book.id, 1, reversed, confidential), { code: "conflict" });
  await assert.rejects(() => f.service.transition(concierge, book.id, "publish", 1), { code: "conflict" });
  await f.service.transition(concierge, book.id, "publish", 2);
  assert.deepEqual((await f.service.readShared(token, "en"))?.sections, [...expected.sections].reverse());
});

test("la publication refuse les traductions manquantes, les rubriques privées et les motifs sensibles", async () => {
  for (const section of [
    { ...defaultDraft.sections[0], body: { fr: "Bon séjour !" } },
    { ...defaultDraft.sections[0], kind: "access_codes" },
    { ...defaultDraft.sections[0], body: { fr: "Code d’accès : 4578", en: "Welcome!" } },
  ]) {
    const { service } = fixture();
    const book = await service.create(owner, 7, { ...defaultDraft, sections: [section] }, confidential);
    await assert.rejects(() => service.transition(owner, book.id, "publish", 1), { code: "invalid" });
    assert.equal((await service.readDraft(owner, book.id)).book.status, "draft");
  }
});

test("rotation, révocation, dépublication et archivage retirent l’accès des anciens liens", async () => {
  const { service } = fixture();
  const book = await service.create(owner, 7, defaultDraft, confidential);
  await assert.rejects(() => service.transition(owner, book.id, "unpublish", 1), { code: "conflict" });
  await service.transition(owner, book.id, "publish", 1);
  const first = await service.rotateLink(owner, book.id);
  const second = await service.rotateLink(owner, book.id);
  assert.notEqual(first, second);
  assert.equal(await service.readShared(first), null);
  assert.ok(await service.readShared(second));
  await service.revokeLink(owner, book.id);
  assert.equal(await service.readShared(second), null);
  const third = await service.rotateLink(owner, book.id);
  await service.transition(owner, book.id, "unpublish", 1);
  assert.equal(await service.readShared(third), null);
  await service.transition(owner, book.id, "publish", 1);
  assert.equal(await service.readShared(third), null);
  const fourth = await service.rotateLink(owner, book.id);
  await service.transition(owner, book.id, "archive", 1);
  assert.equal(await service.readShared(fourth), null);
  await assert.rejects(() => service.transition(owner, book.id, "publish", 1), { code: "conflict" });
});
