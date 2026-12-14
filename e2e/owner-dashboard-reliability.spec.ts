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
  expect(errors).toEqual([]);
});
