import { test, expect, type BrowserContext } from "@playwright/test";
import { encode } from "next-auth/jwt";
import { writeFile } from "node:fs/promises";

const origin = "http://127.0.0.1:3109";
const ownerId = "11111111-1111-4111-8111-111111111111";
const conciergeId = "22222222-2222-4222-8222-222222222222";
const title = "Prestations à la carte — Maison fictive de Noël";

test("recette fictive : recherche → devis → contrat → partage explicite du séjour", async ({ browser }, testInfo) => {
  const mutations: { role: string; path: string; body: Record<string, unknown> }[] = [];
  const unexpected: string[] = [];
  let demand: Record<string, unknown> | null = null;
  let quote: Record<string, unknown> | null = null;
  let collaboration: Record<string, unknown> | null = null;
  let version: Record<string, unknown> | null = null;
  const agreements = new Set<string>();
  const signatures = new Set<string>();
  let reservation: Record<string, unknown> | null = null;
  const quoteMissions: Record<string, unknown>[] = [];
  const quoteInvoices: Record<string, unknown>[] = [];
  const housing = { id: 30, nom_logement: "Maison fictive de Noël", ville: "Vendôme", owner_id: ownerId, menage: { services: [{ label: "Ménage du logement", frequency: "Sur demande" }] } };
  async function persona(context: BrowserContext, role: "owner" | "concierge") {
    const user = { id: role === "owner" ? ownerId : conciergeId, role, firstName: role === "owner" ? "Camille fictive" : "Concierge fictive", email: `${role}@example.test`, city: "Vendôme", onboarding_complete: true };
    const token = await encode({ secret: "traveler-stays-fixture-secret", salt: "authjs.session-token", token: { ...user, sub: user.id }, maxAge: 3600 });
    await context.addCookies([{ name: "authjs.session-token", value: token, domain: "127.0.0.1", path: "/", httpOnly: true }]);
    await context.routeWebSocket(/.*/, socket => {
      // Next.js utilise aussi un canal de débogage pour l’hydratation locale.
      if (new URL(socket.url()).origin === "ws://127.0.0.1:3109") socket.connectToServer();
      else socket.close();
    });
    await context.route("**/*", async route => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.origin !== origin) return route.abort("blockedbyclient");
      if (!url.pathname.startsWith("/api/")) {
        if (request.method() !== "GET") { unexpected.push(`${request.method()} ${url.pathname}`); return route.abort(); }
        return route.continue();
      }
      const path = url.pathname;
      if (path === "/api/weather") return route.fulfill({ status: 503, json: { error: "Météo exclue de la recette fictive" } });
      const body = request.postData() ? request.postDataJSON() : {};
      const write = !["GET", "HEAD"].includes(request.method());
      if (write) mutations.push({ role, path, body: structuredClone(body) });
      let json: unknown;
      if (path === "/api/auth/session") json = { user, expires: "2099-01-01T00:00:00Z" };
      else if (["/api/profiles/current", "/api/profiles/me"].includes(path)) json = user;
      else if (path === "/api/search/professionals") json = { items: [{ id: conciergeId, professional_type: "concierge", display_name: "Conciergerie fictive du Loir", city: "Vendôme", latitude: 47.792, longitude: 1.065, services: ["cleaning_standard"] }], center: { latitude: 47.792, longitude: 1.065 } };
      else if (path === "/api/housing") json = [housing];
      else if (path === "/api/owner/reservations") {
        if (write) {
          expect(collaboration?.status).toBe("active");
          reservation = { ...body, id: "stay-fiction" };
          json = { reservation };
        } else json = { reservations: reservation ? [reservation] : [] };
      } else if (path === "/api/concierge/stays") {
        json = { stays: reservation ? [{ id: reservation.id, reservationId: reservation.id, propertyLabel: reservation.property_label, ownerName: "Camille fictive", primaryTraveler: { displayName: `${reservation.traveler_first_name} ${reservation.traveler_last_name}` }, guestCount: reservation.guest_count, adultCount: reservation.adults_count, childCount: reservation.children_count, infantCount: reservation.infants_count, checkIn: reservation.check_in_at, checkOut: reservation.check_out_at, arrivalTimeWindow: reservation.arrival_time_window, departureTimeWindow: reservation.departure_time_window, status: "to_prepare", extraLinenRequested: false, missions: [] }] : [] };
      } else if (path === "/api/reservations/stay-fiction" && !write) json = { reservation, timeline: [] };
      else if (path === "/api/service-requests") {
        if (write) {
          expect(role).toBe("owner"); expect(body.recipient_ids).toEqual([conciergeId]);
          demand = { ...body, id: "request-fiction", property_housing_id: "30", status: "sent", workflow_status: "sent", recipient_id: "recipient-fiction", recipient_status: "sent", owner_name: "Camille fictive", recipients: [{ id: "recipient-fiction", concierge_profile_id: conciergeId, concierge_name: "Conciergerie fictive du Loir", status: "sent" }] };
          json = { request: demand, recipients: demand!.recipients };
        } else json = { scope: role, items: demand ? [demand] : [] };
      } else if (path === "/api/service-request-recipients/recipient-fiction/respond" && write) {
        expect(role).toBe("concierge"); expect(demand).not.toBeNull();
        demand = { ...demand, recipient_status: body.status };
        json = { recipient: { id: "recipient-fiction", status: body.status } };
      } else if (path.endsWith("/prepare-quote") && write) {
        expect(demand).not.toBeNull(); expect(role).toBe("concierge");
        quote = { id: "quote-fiction", quote_number: "DEV-FICTIF-NOEL", status: "draft", service_request_id: "request-fiction", service_request_recipient_id: "recipient-fiction", owner_profile_id: ownerId, concierge_profile_id: conciergeId, total_amount: 60, subtotal_amount: 60, tax_rate: 0, discount_amount: 0, currency: "EUR", created_at: "2026-12-20T10:00:00Z", valid_until: "2026-12-31", owner: { id: ownerId, first_name: "Camille fictive" }, concierge: { id: conciergeId, company_name: "Conciergerie fictive du Loir" }, quote_items: [{ id: "line-fiction", label: "Ménage du logement", quantity: 1, unit_price: 60, line_total: 60 }], metadata: { billing_mode: "a_la_carte" } };
        demand = { ...demand, quote_id: quote.id, quote_status: "draft" };
        json = { quote };
      } else if (path === "/api/quotes") json = quote ? [quote] : [];
      else if (path === "/api/quotes/quote-fiction" && write) { quote = { ...quote, ...body }; json = quote; }
      else if ((path === "/api/quotes/quote-fiction/status" || path === "/api/service-requests/request-fiction/select") && write) {
        expect(quote).not.toBeNull();
        if (path.endsWith("/select")) {
          expect(body).toEqual({ recipient_id: "recipient-fiction", quote_id: "quote-fiction" });
          body.status = "accepted";
        }
        if (body.status === "sent") expect(role).toBe("concierge");
        if (body.status === "accepted") { expect(role).toBe("owner"); expect(quote!.status).toBe("sent"); }
        quote = { ...quote, status: body.status };
        demand = { ...demand, quote_status: body.status };
        if (body.status === "accepted") {
          collaboration = { id: "collaboration-fiction", status: "pending_handover", housing: { id: 30, name: housing.nom_logement }, owner: { id: ownerId, name: "Camille fictive" }, concierge: { id: conciergeId, name: "Conciergerie fictive du Loir" }, quote: { id: quote.id, number: quote.quote_number }, request: { id: "request-fiction", title } };
          quoteMissions.push({ id: "mission-devis-fiction", title, status: "pending", quote_id: quote.id });
          quoteInvoices.push({ id: "facture-devis-fiction", quote_id: quote.id, status: "draft", total_amount: 60 });
          demand = { ...demand, status: "quote_accepted", workflow_status: "quote_accepted", recipient_status: "selected", selected_concierge_profile_id: conciergeId, mission_id: "mission-devis-fiction", metadata: { selected_quote_id: quote.id } };
        }
        json = { ...quote, accepted_workflow: { kind: "one_off", mission_id: "mission-devis-fiction", invoice_id: "facture-devis-fiction", collaboration_id: collaboration?.id, collaboration_status: collaboration?.status, collaboration_kind: "finalize_contract" }, completed_action: { next_action: "Devis accepté : finalisez votre contrat avec votre concierge avant de transmettre un séjour.", next_href: null, visible_in: ["devis", "demandes", "messages"] } };
      } else if (path.endsWith("/view") && write) json = { ok: true };
      else if (path === "/api/housing-collaborations/collaboration-fiction/conditions") {
        expect(collaboration).not.toBeNull();
        if (request.method() === "PUT") {
          expect(collaboration!.status).toBe("pending_handover");
          version = { id: "77777777-7777-4777-8777-777777777777", contract_id: "contract-fiction", version_number: 1, revision: 1, status: "draft", conditions: body.conditions, proposed_owner_id: ownerId, proposed_concierge_id: conciergeId };
          json = { draft: version };
        } else if (write) {
          expect(version).not.toBeNull();
          expect(body.versionId).toBe(version!.id);
          expect(body.expectedRevision).toBe(version!.revision);
          if (body.action === "propose") version = { ...version, status: "proposed", proposed_by: user.id, proposed_at: "2026-12-20T10:00:00Z" };
          else if (body.action === "accept") {
            expect(version!.status).toBe("proposed"); agreements.add(role);
            version = { ...version, [`${role}_accepted_at`]: "2026-12-20T10:05:00Z", status: agreements.size === 2 ? "ready_to_sign" : "proposed" };
          } else throw new Error("Transition contractuelle inattendue");
          version = { ...version, revision: Number(version!.revision) + 1 };
          json = { version };
        } else json = { draft: version, currentVersion: version, versions: version ? [version] : [], actorId: user.id, signatureState: { versionId: version?.id, collaborationStatus: collaboration!.status, ownerSigned: signatures.has("owner"), conciergeSigned: signatures.has("concierge"), signed: signatures.size === 2, currentActorSigned: signatures.has(role), currentActorRole: role, effectiveStart: "2026-12-20", signatures: [] } };
      } else if (path === "/api/housing-collaborations/collaboration-fiction/signatures" && write) {
        expect(agreements.size).toBe(2); expect(body.versionId).toBe(version!.id);
        expect(body.expectedRevision).toBe(version!.revision);
        signatures.add(role);
        version = { ...version, status: signatures.size === 2 ? "signed" : "signing" };
        if (signatures.size === 2) collaboration = { ...collaboration, status: "active" };
        json = { ok: true };
      } else if (path === "/api/housing-collaborations") json = { items: collaboration && (url.searchParams.get("status") ?? "pending_handover") === collaboration.status ? [collaboration] : [] };
      else if (path === "/api/invoices") json = quoteInvoices;
      else if (path === "/api/missions") json = quoteMissions;
      else if (["/api/reviews", "/api/services/services-catalog", "/api/services/service_pricing", "/api/services/packages"].includes(path)) json = [];
      else if (!write) json = { items: [] };
      else { unexpected.push(`${request.method()} ${path}`); return route.fulfill({ status: 501, json: { error: "Transition non simulée" } }); }
      return route.fulfill({ json });
    });
  }
  const owner = await browser.newContext({ baseURL: origin, serviceWorkers: "block", locale: "fr-FR", timezoneId: "Europe/Paris" });
  const concierge = await browser.newContext({ baseURL: origin, serviceWorkers: "block", locale: "fr-FR", timezoneId: "Europe/Paris" });
  owner.setDefaultNavigationTimeout(180_000); concierge.setDefaultNavigationTimeout(180_000);
  await persona(owner, "owner"); await persona(concierge, "concierge");
  const page = await owner.newPage(); const desk = await concierge.newPage();
  page.setDefaultTimeout(30_000); desk.setDefaultTimeout(30_000);
  page.setDefaultNavigationTimeout(180_000); desk.setDefaultNavigationTimeout(180_000);
  async function openOwnerForm() {
    // Next dev peut recharger cet onglet pendant la compilation de l’écran concierge.
    // Sur desktop, la barre latérale s’ouvre après hydratation du tableau de bord.
    await page.locator(".dashboard-main.with-sidebar")
      .getByRole("button", { name: "Prévenir la conciergerie", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    return dialog;
  }
  async function checkTimes(arrival: string, departure: string, traveler: string, tag: string) {
    for (const width of [1440, 390]) {
      await desk.setViewportSize({ width, height: 900 });
      const display = width === 1440
        ? desk.getByRole("table").locator("tbody tr").filter({ hasText: traveler })
        : desk.locator("article").filter({ hasText: traveler });
      const arrivalField = width === 1440 ? display.getByRole("cell").nth(2) : display.locator("dd").nth(0);
      const departureField = width === 1440 ? display.getByRole("cell").nth(3) : display.locator("dd").nth(1);
      for (const [field, date, time] of [[arrivalField, "25 déc.", arrival], [departureField, "27 déc.", departure]] as const) {
        await expect(field).toContainText(date);
        await expect(field).toContainText(time || "Non renseigné");
        if (!time) await expect(field).not.toContainText(/\d{2}:\d{2}/);
      }
      await display.scrollIntoViewIfNeeded();
      await desk.screenshot({ path: testInfo.outputPath(`${tag}-${width}.png`) });
      const detail = desk.getByRole("complementary", { name: "Détail séjour" });
      for (const [label, date, time] of [["Arrivée", "25 déc. 2026", arrival], ["Départ", "27 déc. 2026", departure]] as const) {
        const field = detail.getByText(label, { exact: true }).first().locator("..");
        await expect(field).toContainText(date);
        await expect(field).toContainText(time || "Non renseigné");
        if (!time) await expect(field).not.toContainText(/\d{2}:\d{2}/);
      }
    }
    await desk.setViewportSize({ width: 1440, height: 900 });
  }
  try {
    await test.step("Recherche, sélection et envoi de la demande à la carte", async () => {
      expect(collaboration).toBeNull();
      await page.goto("/dashboard/owner/concierges?housingId=30");
      await page.getByRole("button", { name: "Sélectionner Conciergerie fictive du Loir", exact: true }).click();
      await page.getByRole("button", { name: "Préparer ma demande", exact: true }).first().click();
      const form = page.locator("#owner-request-panel");
      await form.getByRole("button", { name: /Gestion partielle/ }).click();
      await form.getByRole("textbox").first().fill(title);
      await form.getByRole("textbox", { name: "Logement concerné", exact: true }).fill(housing.nom_logement);
      await form.getByRole("button", { name: "Ménage du logement", exact: true }).click();
      await form.getByRole("button", { name: "Envoyer ma demande", exact: true }).click();
      await expect.poll(() => demand?.title).toBe(title);
      expect(collaboration).toBeNull();
    });
    await test.step("La concierge ouvre la demande, prépare et transmet le devis", async () => {
      await desk.goto("/dashboard/concierge/demandes");
      await desk.getByRole("button", { name: "Voir la demande", exact: true }).click();
      await expect(desk.getByText(title, { exact: true }).first()).toBeVisible();
      await desk.getByRole("button", { name: "Je suis intéressée", exact: true }).click();
      await expect(desk.getByText("Demande marquée comme intéressante.", { exact: true })).toBeVisible();
      await desk.getByRole("button", { name: "Voir la demande", exact: true }).click();
      await desk.getByRole("button", { name: "Préparer le devis", exact: true }).click();
      await expect(desk).toHaveURL(/billing\?quote=quote-fiction/, { timeout: 90_000 });
      await expect(desk.getByRole("heading", { name: "DEV-FICTIF-NOEL", exact: true })).toBeVisible();
      await desk.getByRole("button", { name: "Enregistrer", exact: true }).click();
      await desk.getByRole("button", { name: "Envoyer", exact: true }).click();
      await expect.poll(() => quote?.status).toBe("sent");
    });
    await test.step("Le propriétaire retrouve et accepte le bon devis", async () => {
      await page.goto("/dashboard/owner/devis");
      await expect(page.getByText(title, { exact: true }).first()).toBeVisible();
      await expect(page.getByRole("link", { name: "Ouvrir le devis", exact: true })).toHaveAttribute("href", "/api/quotes/quote-fiction/document");
      await expect(page.getByText("Conciergerie fictive du Loir", { exact: true }).first()).toBeVisible();
      await page.getByRole("button", { name: "Retenir ce concierge", exact: true }).click();
      await expect.poll(() => quote?.status).toBe("accepted");
      expect(collaboration?.status).toBe("pending_handover");
      const beforeActivation = await owner.newPage();
      await beforeActivation.goto("/dashboard/owner/reservations");
      await expect(beforeActivation.getByText(/Aucune collaboration active pour le moment|Sélectionnez un logement et sa conciergerie pour transmettre un séjour/)).toBeVisible();
      await beforeActivation.getByRole("button", { name: "Prévenir la conciergerie", exact: true }).click();
      const blockedDialog = beforeActivation.getByRole("dialog");
      await blockedDialog.getByLabel("Prénom", { exact: true }).fill("Alex");
      await blockedDialog.getByLabel(/^Total voyageurs/).fill("2");
      await blockedDialog.getByLabel(/^Adultes/).fill("2");
      await blockedDialog.getByLabel("Date arrivée", { exact: true }).fill("2026-12-25");
      await blockedDialog.getByLabel("Date départ", { exact: true }).fill("2026-12-27");
      const beforeAttempt = mutations.length;
      await blockedDialog.getByRole("button", { name: "Envoyer à la concierge", exact: true }).click();
      await expect(blockedDialog.getByText(/Aucune conciergerie partenaire acceptée/)).toBeVisible();
      expect(mutations.length).toBe(beforeAttempt);
      expect(reservation).toBeNull();
      await beforeActivation.close();
      // Reprendre le devis depuis les données simulées après la compilation des réservations.
      await page.goto("/dashboard/owner/devis");
      await page.getByRole("button", { name: "Consulter / préparer les conditions", exact: true }).click();
    });
    await test.step("Conditions à la carte, accords bilatéraux et deux signatures", async () => {
      await page.getByLabel("Date de début", { exact: true }).fill("2026-12-20");
      await expect(page.getByLabel(/^Mode général/)).toHaveValue("A_LA_CARTE");
      await page.locator("fieldset").filter({ has: page.locator("legend", { hasText: /^Ménage$/ }) }).getByLabel(/^Prestation/).selectOption("SUR_DEMANDE");
      await page.getByRole("button", { name: "Enregistrer le brouillon", exact: true }).click();
      await page.getByRole("button", { name: "Proposer ces conditions", exact: true }).click();
      await page.getByRole("button", { name: "Accepter les conditions", exact: true }).click();
      expect(collaboration?.status).toBe("pending_handover");
      await desk.goto("/dashboard/concierge/demandes");
      await desk.getByRole("button", { name: "Consulter / préparer les conditions", exact: true }).click();
      await desk.getByRole("button", { name: "Accepter les conditions", exact: true }).click();
      await desk.getByRole("button", { name: "Signer le contrat", exact: true }).click();
      await expect.poll(() => signatures.size).toBe(1);
      expect(collaboration?.status).toBe("pending_handover");
      await page.reload();
      await page.getByRole("button", { name: "Consulter / préparer les conditions", exact: true }).click();
      await page.getByRole("button", { name: "Signer le contrat", exact: true }).click();
      await expect.poll(() => collaboration?.status).toBe("active");
      await expect(page.getByText("Contrat signé. Collaboration active.", { exact: true })).toBeVisible();
    });
    await test.step("Saisie puis partage explicite : deux adultes du 25 au 27 décembre", async () => {
      await page.goto("/dashboard/owner/reservations");
      const dialog = await openOwnerForm();
      await dialog.getByLabel("Prénom", { exact: true }).fill("Alex");
      await dialog.getByLabel("Nom", { exact: true }).fill("Fictif");
      await dialog.getByLabel(/^Total voyageurs/).fill("2");
      await dialog.getByLabel(/^Adultes/).fill("2");
      await dialog.getByLabel("Date arrivée", { exact: true }).fill("2026-12-25");
      await dialog.getByLabel("Date départ", { exact: true }).fill("2026-12-27");
      await dialog.getByLabel("Heure arrivée", { exact: true }).fill("");
      await dialog.getByLabel("Heure départ", { exact: true }).fill("");
      await dialog.getByLabel(/Consigne pour la concierge/).fill("Les voyageurs apportent leur propre linge de lit.");
      await expect(dialog.getByText("Ménage du logement", { exact: true })).toBeVisible();
      await expect(dialog.getByText("Ménage du logement · Sur demande", { exact: true })).toBeVisible();
      await dialog.locator("summary").filter({ hasText: "Ajouter des détails opérationnels" }).click();
      await dialog.getByRole("button", { name: "Check-in", exact: true }).click();
      expect(reservation).toBeNull();
      const beforeShare = mutations.length;
      await dialog.getByRole("button", { name: "Envoyer à la concierge", exact: true }).click();
      await expect(dialog).toBeHidden();
      expect(mutations.slice(beforeShare).map(item => item.path)).toEqual(["/api/owner/reservations"]);
      expect(reservation).not.toBeNull();
      expect(reservation).toMatchObject({ guest_count: 2, adults_count: 2, status: "shared", concierge_profile_id: conciergeId, collaboration_id: "collaboration-fiction", arrival_time_window: null, departure_time_window: null });
      expect(String(reservation!.owner_notes)).toContain("Les voyageurs apportent leur propre linge de lit.");
      const metadata = reservation!.metadata as Record<string, unknown>;
      // Continuer la vérification de réception, tout en conservant l’échec du partage.
      expect.soft(metadata.requested_actions, "Le partage ne doit déduire aucune prestation supplémentaire").toEqual([]);
      expect(metadata.requested_actions).not.toContain("linen");
      expect(metadata.housing_id).toBe("30");
      expect(reservation!.property_label).toBe(housing.nom_logement);
      expect(quoteMissions).toHaveLength(1); expect(quoteInvoices).toHaveLength(1);
      expect(metadata.arrival_date).toBe("2026-12-25"); expect(metadata.departure_date).toBe("2026-12-27");
      expect((Date.parse(String(metadata.departure_date)) - Date.parse(String(metadata.arrival_date))) / 86400000).toBe(2);
    });
    await test.step("La concierge retrouve le logement, les dates, les adultes et le linge", async () => {
      await desk.goto("/dashboard/concierge/sejours");
      await desk.getByRole("button", { name: "Tous", exact: true }).click();
      await expect(desk.getByText(housing.nom_logement, { exact: true }).first()).toBeVisible();
      await expect(desk.getByText("Les voyageurs apportent leur propre linge de lit.")).toBeVisible();
      await expect(desk.getByText(/25 déc/).first()).toBeVisible();
      await expect(desk.getByText(/27 déc/).first()).toBeVisible();
      await expect(desk.getByRole("table").getByText("2 adultes", { exact: true })).toBeVisible();
      expect(reservation!.adults_count).toBe(2);
      await checkTimes("", "", "Alex Fictif", "heures-absentes");
      await expect.soft(desk.getByRole("complementary", { name: "Détail séjour" }).getByText(/\b2 adultes\b|\badultes\s*:?\s*2\b/i), "Le détail concierge doit permettre de distinguer deux adultes du seul total voyageurs").toBeVisible({ timeout: 3_000 });
      await desk.screenshot({ path: testInfo.outputPath("reception-concierge.png"), fullPage: true });
      expect(mutations.some(item => /linen|artisan|invoices\/from|missions/.test(item.path))).toBe(false);
    });
    await test.step("Ménage commandé explicitement : une seule occurrence, autre prestation et linge préservés", async () => {
      const dialog = await openOwnerForm();
      await dialog.getByLabel("Prénom", { exact: true }).fill("Sam");
      await dialog.getByLabel("Nom", { exact: true }).fill("Fictif");
      await dialog.getByLabel(/^Total voyageurs/).fill("2");
      await dialog.getByLabel(/^Adultes/).fill("2");
      await dialog.getByLabel("Date arrivée", { exact: true }).fill("2026-12-25");
      await dialog.getByLabel("Date départ", { exact: true }).fill("2026-12-27");
      await dialog.getByLabel("Heure arrivée", { exact: true }).fill("");
      await dialog.getByLabel("Heure départ", { exact: true }).fill("");
      await dialog.getByLabel(/Consigne pour la concierge/).fill("Les voyageurs apportent leur propre linge de lit.");
      await expect(dialog.getByText("Ménage du logement", { exact: true })).toBeVisible();
      await expect(dialog.getByText("Ménage du logement · Sur demande", { exact: true })).toBeVisible();
      await dialog.locator("summary").filter({ hasText: "Ajouter des détails opérationnels" }).click();
      await dialog.getByRole("button", { name: "Check-in", exact: true }).click();
      await dialog.getByRole("button", { name: "Check-in", exact: true }).click();
      await dialog.getByRole("button", { name: "Check-out", exact: true }).click();
      await dialog.getByRole("button", { name: "Ménage", exact: true }).click();
      const beforeShare = mutations.length;
      await dialog.getByRole("button", { name: "Envoyer à la concierge", exact: true }).click();
      await expect(dialog).toBeHidden();
      expect(mutations.slice(beforeShare).map(item => item.path)).toEqual(["/api/owner/reservations"]);
      const sent = mutations[beforeShare].body;
      const metadata = sent.metadata as Record<string, unknown>;
      expect(metadata.requested_actions).toEqual(["checkin", "checkout", "cleaning"]);
      expect((metadata.requested_actions as string[]).filter(action => action === "cleaning")).toHaveLength(1);
      expect(metadata.source_quote_services).toContain("Ménage du logement");
      expect(metadata.source_housing_services).toContain("Ménage du logement · Sur demande");
      expect(String(sent.owner_notes)).toContain("Les voyageurs apportent leur propre linge de lit.");
      expect(metadata.requested_actions).not.toContain("linen");
      expect(quoteMissions).toHaveLength(1); expect(quoteInvoices).toHaveLength(1);
      await desk.reload();
      await desk.getByRole("button", { name: "Tous", exact: true }).click();
      await expect(desk.getByText("Sam Fictif", { exact: true }).first()).toBeVisible();
      await expect(desk.getByText("Les voyageurs apportent leur propre linge de lit.")).toBeVisible();
    });
    await test.step("Horaires explicites : minuit, heures ordinaires et champs indépendants sur desktop/mobile", async () => {
      for (const [tag, arrival, departure] of [
        ["minuit-explicite", "00:00", "00:00"],
        ["heures-ordinaires", "16:30", "10:15"],
        ["arrivee-seule", "00:00", ""],
        ["depart-seul", "", "10:15"],
      ]) {
        const dialog = await openOwnerForm();
        await dialog.getByLabel("Prénom", { exact: true }).fill("Horaire");
        await dialog.getByLabel("Nom", { exact: true }).fill(tag);
        await dialog.getByLabel(/^Total voyageurs/).fill("2");
        await dialog.getByLabel(/^Adultes/).fill("2");
        await dialog.getByLabel("Date arrivée", { exact: true }).fill("2026-12-25");
        await dialog.getByLabel("Date départ", { exact: true }).fill("2026-12-27");
        await dialog.getByLabel("Heure arrivée", { exact: true }).fill(arrival);
        await dialog.getByLabel("Heure départ", { exact: true }).fill(departure);
        await dialog.getByLabel(/Consigne pour la concierge/).fill("Les voyageurs apportent leur propre linge de lit.");
        await dialog.locator("summary").filter({ hasText: "Ajouter des détails opérationnels" }).click();
        await dialog.getByRole("button", { name: "Check-in", exact: true }).click();
        const beforeShare = mutations.length;
        await dialog.getByRole("button", { name: "Envoyer à la concierge", exact: true }).click();
        await expect(dialog).toBeHidden();
        expect(mutations.slice(beforeShare).map(item => item.path)).toEqual(["/api/owner/reservations"]);
        const sent = mutations[beforeShare].body;
        expect(sent.arrival_time_window).toBe(arrival || null);
        expect(sent.departure_time_window).toBe(departure || null);
        const metadata = sent.metadata as Record<string, unknown>;
        expect(metadata.arrival_date).toBe("2026-12-25");
        expect(metadata.departure_date).toBe("2026-12-27");
        expect((Date.parse(String(metadata.departure_date)) - Date.parse(String(metadata.arrival_date))) / 86400000).toBe(2);
        expect(metadata.requested_actions).toEqual([]);
        expect(String(sent.owner_notes)).toContain("Les voyageurs apportent leur propre linge de lit.");
        await desk.reload();
        await desk.getByRole("button", { name: "Tous", exact: true }).click();
        await checkTimes(arrival, departure, `Horaire ${tag}`, tag);
      }
    });
  } finally {
    const evidence = JSON.stringify({ mutations, unexpected, collaboration, reservation, quoteMissions, quoteInvoices }, null, 2);
    await writeFile(testInfo.outputPath("transitions.json"), evidence, "utf8");
    await testInfo.attach("transitions-simulees", { body: evidence, contentType: "application/json" });
    expect.soft(unexpected).toEqual([]);
    await Promise.allSettled([owner.close(), concierge.close()]);
  }
});
