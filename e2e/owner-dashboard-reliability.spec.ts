import { test, expect } from "@playwright/test";
import { encode } from "next-auth/jwt";

test("cockpit propriétaire : états réels, actions et responsive sans doublon sidebar", async ({ page, context }) => {
  const user = { id: "11111111-1111-4111-8111-111111111111", firstName: "Nathalie", role: "owner",
    email: "owner@example.test", onboarding_complete: true, availability_hours: null };
  const token = await encode({ secret: "planetls-owner-visual-fixture-secret", salt: "authjs.session-token",
    token: { ...user, sub: user.id }, maxAge: 3600 });
  await context.addCookies([{ name: "authjs.session-token", value: token, domain: "127.0.0.1", path: "/" }]);
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  let populated = false;
  await context.route("**/*", async route => {
    const url = new URL(route.request().url());
    if (url.hostname !== "127.0.0.1") return route.abort();
    if (!url.pathname.startsWith("/api/")) return route.continue();
    if (url.pathname.includes("weather")) return route.fulfill({ status: 503, json: { error: "Météo indisponible en recette" } });
    // Every API response is local and synthetic; no Supabase or external service is contacted.
    let body: unknown = [];
    if (url.pathname === "/api/auth/session") body = { user, expires: "2099-01-01T00:00:00Z" };
    else if (url.pathname === "/api/profiles/current") body = user;
    else if (url.pathname === "/api/profiles/concierges") body = { items: [] };
    else if (url.pathname === "/api/housing") body = [{ id: 1, nom_logement: "Logement test", statut: "draft",
      infos: { equipements: "Wi-Fi, Piscine, Parking, Terrasse" } }];
    else if (url.pathname === "/api/quotes") body = populated ? [{ id: "quote-1", status: "sent" }] : [];
    else if (url.pathname === "/api/missions") body = populated ? [
      { id: "planned-1", title: "Intervention planifiée de recette", status: "scheduled", property_id: 1,
        scheduled_start: new Date(Date.now() + 86400000).toISOString() },
      { id: "urgent-1", title: "Urgence de recette", status: "pending", priority: "urgent", scheduled_start: null },
      { id: "completed-1", title: "Urgence déjà terminée", status: "completed", priority: "urgent" },
    ] : [];
    else if (url.pathname === "/api/service-requests") body = { items: populated ? [{ id: "request-1", status: "information_requested" }, { id: "request-2", status: "completed" }] : [] };
    else if (url.pathname === "/api/invoices") body = populated ? [{ id: "invoice-1", status: "sent" }] : [];
    else if (url.pathname === "/api/messages/conversations") body = { items: populated ? [{ id: "message-1", unread_count: 2 }] : [] };
    await route.fulfill({ json: body });
  });
  await page.goto("/dashboard/owner");
  await expect(page.getByRole("heading", { name: "Bonjour Nathalie" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Finalisez votre espace" })).toBeVisible();
  await expect(page.getByText("0/2", { exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Configuration de votre espace" }).getByRole("listitem")).toHaveCount(2);
  await expect(page.getByText("Votre espace est configuré", { exact: true })).toHaveCount(0);
  await page.getByRole("link", { name: /Configurer mes préférences/ }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("dialog").getByRole("button", { name: "Fermer", exact: true }).click();
  await expect(page.getByText("Ménage à terminer", { exact: false })).toHaveCount(0);
  await expect(page.getByText("Dépannage serrure", { exact: false })).toHaveCount(0);
  await expect(page.getByText("Aucun séjour ni aucune intervention planifiés dans les sept prochains jours parmi les éléments chargés.")).toBeVisible();
  await expect(page.getByText("Wi-Fi · Piscine · Parking", { exact: true })).toBeVisible();
  const quickActions = page.getByLabel("Actions rapides propriétaire");
  await expect(page.getByText("Fréquence d’aide", { exact: true })).toBeVisible();
  await expect(page.getByText("Aucun profil à afficher pour cette recherche.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Explorer", exact: true })).toHaveAttribute("href", "/dashboard/owner/concierges");
  await expect(page.getByText("Météo indisponible", { exact: true }).first()).toBeAttached();
  await expect(page.locator('[aria-label="Actions rapides propriétaire"] + section')).toHaveAttribute("aria-label", "Indicateurs principaux propriétaire");
  await expect(quickActions.getByRole("link", { name: "Ajouter une réservation" })).toHaveAttribute("href", "/dashboard/owner/reservations");
  await expect(quickActions.getByRole("link", { name: "Créer une mission" })).toHaveAttribute("href", "/dashboard/owner/demandes");
  for (const width of [1440, 768, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(page.getByRole("complementary", { name: "Sidebar", exact: true })).toHaveCount(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const geometry = await page.locator(".headerBandeau").evaluate(el => {
      const bounds = el.getBoundingClientRect();
      const copy = el.querySelector(".headerCopy")!.getBoundingClientRect();
      return { top: bounds.top, bottom: bounds.bottom, left: bounds.left, right: bounds.right,
        copyTop: copy.top, copyBottom: copy.bottom, copyLeft: copy.left, copyRight: copy.right };
    });
    expect(geometry.copyTop).toBeGreaterThanOrEqual(geometry.top);
    expect(geometry.copyBottom).toBeLessThanOrEqual(geometry.bottom);
    expect(geometry.copyLeft).toBeGreaterThanOrEqual(geometry.left);
    expect(geometry.copyRight).toBeLessThanOrEqual(geometry.right);
    await page.screenshot({ path: `test-results/owner-reliability-${width}.png`, fullPage: true });
  }
  populated = true;
  await page.reload();
  const actions = page.locator("#owner-actions");
  await expect(actions.getByRole("link")).toHaveCount(5);
  // 1 logement + 1 devis + 1 facture + 2 messages + 1 demande nécessitant une réponse.
  const kpi = page.getByRole("link", { name: /Actions requises/ });
  await expect(kpi).toContainText("6");
  await expect(kpi).toHaveAttribute("href", "#owner-actions");
  await expect(page.getByRole("region", { name: "Prochaines étapes" }).getByText("Intervention planifiée de recette")).toBeVisible();
  await expect(page.getByRole("link", { name: /Urgence de recette.*Date non planifiée/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /⚠️.*Urgence déjà terminée/ })).toHaveCount(0);
  await kpi.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#owner-actions$/);

  await page.route("**/api/profiles/concierges?*", route => route.fulfill({ status: 503, json: {} }));
  await page.route("**/api/housing", route => route.fulfill({ status: 500, json: {} }));
  await page.reload();
  const retry = page.getByRole("button", { name: "Réessayer" });
  await expect(retry).toBeVisible();
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/api/housing", async route => {
    await pending;
    await route.fulfill({ json: [] });
  });
  await retry.click();
  await expect(page.getByRole("status").filter({ hasText: "Chargement de votre tableau de bord" })).toBeVisible();
  release();
  await expect(page.getByText(/Ajoutez votre premier logement/)).toBeVisible({ timeout: 90000 });
  await expect(page.getByRole("alert").filter({ hasText: "Profils indisponibles" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("cockpit V3 : personnalisation, périmètres, accessibilité et apparences", async ({ page, context }) => {
  test.setTimeout(300_000);
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(e.message));
  const user = { id: "11111111-1111-4111-8111-111111111111", role: "owner", firstName: "Test", email: "owner@example.test",
    onboarding_complete: true, availability_hours: "" };
  let management = "autonomous";
  let count = 2;
  const login = async () => {
    const token = await encode({ secret: "planetls-owner-visual-fixture-secret", salt: "authjs.session-token",
      token: { ...user, sub: user.id }, maxAge: 3600 });
    await context.addCookies([{ name: "authjs.session-token", value: token, domain: "127.0.0.1", path: "/" }]);
  };
  await login();
  await context.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.hostname !== "127.0.0.1") return route.abort();
    if (!url.pathname.startsWith("/api/")) return route.continue();
    user.availability_hours = JSON.stringify({ preferences: { ownerOnboardingV1: {
      managementMode: management, situation: "already_renting", helpFrequency: "regular",
    } } });
    const payload: Record<string, unknown> = {
      "/api/auth/session": { user, expires: "2099-01-01T00:00:00Z" },
      "/api/profiles/current": user,
      "/api/housing": [
        { id: 1, nom_logement: "Appartement de démonstration", ville: "Lyon", statut: "active",
          infos: { guest_capacity: 4, amenities: ["Piscine", "Parking", "Télévision", "SSID : privé"] } },
        { id: 2, nom_logement: "Studio de démonstration", ville: "Lyon", statut: "draft", infos: { guest_capacity: 2 } },
      ].slice(0, count).concat([
        { id: 3, nom_logement: "Archive masquée", ville: "Lyon", statut: "deleted", infos: { guest_capacity: 1 } },
        { id: 4, nom_logement: "Archive masquée", ville: "Lyon", statut: "archived", infos: { guest_capacity: 1 } },
      ]),
      "/api/housing-collaborations": { items: [{ id: "demo", status: "active", housing: { id: 1, name: "Appartement" }, concierge: { name: "Partenaire de démonstration" } }] },
      "/api/missions": [
        { id: "old", title: "Urgence archivée", status: "pending", priority: "urgent", property_id: 3 },
        { id: "visit", status: "scheduled", title: "Accueil", metadata: { mission_kind: "traveler_stay" }, property_id: 1,
          scheduled_start: new Date(Date.now() + 86400000).toISOString(), scheduled_end: new Date(Date.now() + 259200000).toISOString() },
        { id: "urgent", status: "pending", priority: "urgent", title: "Intervention de démonstration", property_id: 2 },
      ],
      "/api/invoices": [{ id: "sample", invoice_number: "Exemple", balance_amount: 123456.78, currency: "EUR", status: "issued" }],
      "/api/profiles/concierges": { items: [] },
    };
    if (url.pathname === "/api/weather") return route.fulfill({ status: 502, json: {} });
    return route.fulfill({ json: payload[url.pathname] ?? [] });
  });
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const filter = page.getByLabel("Filtrer le cockpit par logement");
  await page.goto("/dashboard/owner");
  await expect(button("Standard")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("Partenaire de démonstration", { exact: true })).toBeVisible();
  await expect(page.getByText(/123.*456,78 EUR/).first()).toBeVisible();
  for (const width of [1440, 768, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: `test-results/owner-v3-${width}.png`, fullPage: true, animations: "disabled" });
    for (const [mode, size] of [["Simplifié", "Taille normale"], ["Standard", "Texte plus grand"], ["Expert", "Texte tres grand"]]) {
      await button(mode).click();
      await expect(page.getByText(/Archive masquée|Urgence archivée/)).toHaveCount(0);
      await expect(filter.locator("option")).toHaveCount(3);
      await button("Taille normale").click();
      await page.screenshot({ path: `test-results/cockpit-${mode}-${width}.png`, fullPage: true, animations: "disabled" });
      await button(size).click();
      await expect(button(size)).toHaveAttribute("aria-pressed", "true");
      await expect(page.getByRole("region", { name: "Urgences du compte" })).toBeVisible();
      await expect(page.getByText("Comparaison des logements", { exact: true })).toHaveCount(mode === "Expert" ? 1 : 0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), width + " " + mode).toBe(true);
    }
    await button("Standard").click();
    await button("Taille normale").click();
    for (const [label, file] of [["Personnaliser", "options"], ["Aperçu rapide", "apercu"]]) {
      const trigger = button(label).first();
      let housingBefore = "";
      if (file === "apercu") {
        await trigger.scrollIntoViewIfNeeded();
        housingBefore = await filter.inputValue();
      }
      await trigger.focus();
      await page.keyboard.press("Enter");
      const panel = page.getByRole("dialog");
      await expect(panel).toBeVisible();
      if (file === "apercu") {
        await expect(panel.getByRole("heading", { name: "Appartement de démonstration" })).toBeVisible();
        await expect(panel.getByRole("button", { name: "Fermer" })).toBeFocused();
        await expect(panel.getByText("Partenaire de démonstration")).toBeVisible();
        await expect(panel.getByText(/Piscine · Parking · Télévision/)).toBeVisible();
        await expect(panel.getByText(/SSID/)).toHaveCount(0);
        await expect(panel.locator('[style*="television-svgrepo-com.svg"][aria-hidden="true"]')).toHaveCount(1);
        await expect(panel.locator('[style*="washing-machine-svgrepo-com.svg"]')).toHaveCount(1);
        const labels = await panel.locator("dt").allTextContents();
        expect(new Set(labels).size).toBe(10);
        expect(labels).toHaveLength(10);
      }
      expect(await panel.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
      if (file === "apercu") {
        const bounds = await panel.boundingBox();
        expect(bounds).not.toBeNull();
        expect(bounds!.x).toBeGreaterThanOrEqual(0);
        expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width + 1);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      }
      await page.screenshot({ path: `test-results/cockpit-${file}-${width}.png`, animations: "disabled" });
      if (file === "apercu") {
        const link = panel.getByRole("link", { name: "Ouvrir le dossier complet" });
        expect(await link.evaluate(el => getComputedStyle(el).color !== getComputedStyle(el).backgroundColor)).toBe(true);
        await page.setViewportSize({ width, height: 550 });
        await expect.poll(() => panel.evaluate(el => el.scrollHeight > el.clientHeight)).toBe(true);
        const close = panel.getByRole("button", { name: "Fermer" });
        const links = panel.getByRole("link");
        const linkCount = await links.count();
        expect(linkCount).toBeGreaterThan(0);

        await close.focus();
        await page.keyboard.press("Shift+Tab");
        await expect(links.nth(linkCount - 1)).toBeFocused();
        for (let index = linkCount - 1; index > 0; index--) {
          await page.keyboard.press("Shift+Tab");
          await expect(links.nth(index - 1)).toBeFocused();
        }
        await page.keyboard.press("Shift+Tab");
        await expect(close).toBeFocused();
        for (let index = 0; index < linkCount; index++) {
          await page.keyboard.press("Tab");
          await expect(links.nth(index)).toBeFocused();
        }
        await page.keyboard.press("Tab");
        await expect(close).toBeFocused();
      }
      await panel.evaluate(el => el.scrollTop = el.scrollHeight);
      await expect(panel.getByRole("button", { name: "Fermer" })).toBeInViewport();
      if (file === "apercu" && width === 768) {
        await panel.getByRole("button", { name: "Fermer" }).click();
      } else {
        await page.keyboard.press("Escape");
      }
      await expect(panel).toHaveCount(0);
      await expect(trigger).toBeFocused();
      if (file === "apercu") {
        await expect(button("Standard")).toHaveAttribute("aria-pressed", "true");
        await expect(filter).toHaveValue(housingBefore);
      }
      await page.setViewportSize({ width, height: 900 });
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const [theme, label] of [["sepia", "Sepia 1900"], ["art-deco", "Art Deco"], ["mucha-dark", "Mucha Nocturne"], ["light", "Mode clair"]]) {
    await button("Changer de thème").click();
    await button("Sélectionner thème " + label).click();
    await expect(button("Standard")).toBeVisible();
    await expect(page.locator("body")).toHaveAttribute("data-theme", theme);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: `test-results/cockpit-theme-${theme}.png`, animations: "disabled" });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  await page.setViewportSize({ width: 390, height: 900 });
  await filter.selectOption("1");
  await button("Ignorer").click();
  await filter.selectOption("2");
  await expect(button("Ignorer").first()).toBeVisible();
  await expect(page.getByText("Partenaire de démonstration", { exact: true })).toHaveCount(0);
  const memo = page.locator("#owner-memo");
  await memo.fill("Mémo privé de recette");
  await button("Enregistrer").click();
  await page.reload();
  await expect(memo).toHaveValue("Mémo privé de recette");
  const open = button("Aperçu rapide");
  await open.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("button", { name: "Fermer" })).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(dialog.getByRole("link", { name: "Ouvrir le dossier complet" })).toBeFocused();
  await expect(dialog.getByText("Non renseigné").first()).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(open).toBeFocused();
  const navigationUrl = page.url();
  for (const mode of ["Simplifié", "Standard", "Expert"]) {
    await button(mode).click();
    await expect(button(mode)).toHaveAttribute("aria-pressed", "true");
    const trigger = button("Aperçu rapide").first();
    await trigger.scrollIntoViewIfNeeded();
    const cockpitScrollBefore = await page.evaluate(() => document.scrollingElement!.scrollTop);
    await trigger.click();
    await expect(dialog.getByRole("heading", { name: "Studio de démonstration" })).toBeVisible();
    await expect(filter).toHaveValue("2");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await dialog.getByRole("button", { name: "Fermer" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
    await expect(button(mode)).toHaveAttribute("aria-pressed", "true");
    await expect(filter).toHaveValue("2");
    await expect.poll(() => page.evaluate(() => document.scrollingElement!.scrollTop)).toBe(cockpitScrollBefore);
    expect(page.url()).toBe(navigationUrl);
  }

  await button("Standard").click();
  await filter.selectOption("");
  const firstPropertyTrigger = button("Aperçu rapide").nth(0);
  await firstPropertyTrigger.scrollIntoViewIfNeeded();
  await firstPropertyTrigger.click();
  await expect(dialog.getByRole("heading", { name: "Appartement de démonstration" })).toBeVisible();
  await expect(dialog.getByText("Partenaire de démonstration", { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Fermer" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(firstPropertyTrigger).toBeFocused();

  const secondPropertyTrigger = button("Aperçu rapide").nth(1);
  await secondPropertyTrigger.scrollIntoViewIfNeeded();
  await secondPropertyTrigger.click();
  await expect(dialog.getByRole("heading", { name: "Studio de démonstration" })).toBeVisible();
  await expect(dialog.getByText("Partenaire de démonstration", { exact: true })).toHaveCount(0);
  await expect(dialog.getByText(/Piscine · Parking · Télévision/)).toHaveCount(0);
  await expect(dialog.getByText(/SSID/)).toHaveCount(0);
  await dialog.getByRole("button", { name: "Fermer" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(secondPropertyTrigger).toBeFocused();
  await filter.selectOption("2");
  await button("Expert").click();
  await button("Personnaliser").click();
  await button("Monter Mes logements").click();
  await expect(dialog.getByRole("status")).toContainText("Enregistré sur cet appareil");
  const toolsToggle = dialog.getByRole("checkbox", { name: "Conseils, raccourcis et mémo" });
  await toolsToggle.uncheck();
  await button("Fermer").click();
  await page.reload();
  await expect(button("Expert")).toHaveAttribute("aria-pressed", "true");
  await expect(filter).toHaveValue("2");
  await button("Personnaliser").click();
  await expect(toolsToggle).not.toBeChecked();
  await expect(dialog.getByRole("checkbox").nth(1)).toHaveAccessibleName("Mes logements");
  await button("Fermer").click();
  management = "full_delegation";
  await page.reload();
  await expect(button("Standard")).toHaveAttribute("aria-pressed", "true");
  await expect(filter).toHaveValue("");
  management = "supported";
  await page.reload();
  await expect(button("Standard")).toHaveAttribute("aria-pressed", "true");
  management = "autonomous";
  count = 1;
  await page.reload();
  await expect(button("Expert")).toHaveAttribute("aria-pressed", "true");
  await expect(filter).toHaveValue("");
  user.id = "22222222-2222-4222-8222-222222222222";
  await login();
  await page.reload();
  await expect(button("Standard")).toHaveAttribute("aria-pressed", "true");
  await expect(memo).toHaveValue("");
  await button("Expert").click();
  await button("Personnaliser").click();
  page.once("dialog", d => d.dismiss());
  await button("Réinitialiser").click();
  await expect(button("Expert")).toHaveAttribute("aria-pressed", "true");
  page.once("dialog", d => d.accept());
  await button("Réinitialiser").click();
  await expect(dialog.getByRole("status")).toContainText("Enregistré sur cet appareil");
  await button("Fermer").click();
  await page.reload();
  await expect(button("Standard")).toHaveAttribute("aria-pressed", "true");
  expect(errors).toEqual([]);
});
