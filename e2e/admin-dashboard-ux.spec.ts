import { test, expect } from "@playwright/test";
import { createRequire } from "node:module";
const { buildAdminUx } = createRequire(import.meta.url)("./admin-dashboard-ux-render.cjs") as { buildAdminUx: (before: boolean) => { html: string; script: string } };

test("accueil Administration compact : captures et navigation sans accès distant", async ({ page }) => {
  const before = process.env.PLANETLS_UX_CAPTURE === "before";
  const errors: string[] = [];
  let overviewReady = false;
  let overviewComplete = true;
  const methods: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/*", route => {
    methods.push(route.request().method());
    const pathname = new URL(route.request().url()).pathname;
    if (overviewReady && pathname === "/api/admin/operations") return route.fulfill({ headers: { "access-control-allow-origin": "*" }, json: { health: { available: true }, requests: [], missions: [], invoiceCount: 0 } });
    if (overviewReady && pathname === "/api/admin/control-tower") return route.fulfill({ headers: { "access-control-allow-origin": "*" }, json: { health: { fullyVerifiable: true }, summary: { totalProblems: 0, onboarding: { total: 0, healthy: 0, warning: 0, danger: 0 }, missions: { total: 0, healthy: 0, warning: 0, danger: 0 }, messages: { total: 0, healthy: 0, warning: 0, danger: 0 } } } });
    if (overviewReady && new URL(route.request().url()).pathname === "/api/admin/overview") return route.fulfill({ headers: { "access-control-allow-origin": "*" }, json: {
      health: { available: overviewComplete, reasons: overviewComplete ? [] : ["Source logements indisponible"] },
      summary: { totalUsers: 3, properties: 2, missions: 1, invoices: 1, onboardingComplete: 0, emailConfirmed: 0 },
      users: [], spotlights: { onboardingAlerts: [], recentlySignedIn: [] },
    } });
    if (route.request().url().includes("/api/")) return route.fulfill({ status: 503, headers: { "access-control-allow-origin": "*" }, json: {} });
    return route.abort();
  });
  const bundle = buildAdminUx(before);
  await page.setContent(bundle.html);
  await page.addScriptTag({ content: bundle.script });
  await expect(page.getByRole("heading", { name: before ? "Aujourd'hui sur PlanetLS" : "Administration", exact: true })).toBeVisible().catch(() => { throw new Error(`Rendu isolé : ${errors.join(" ; ") || "titre absent"}`); });
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.screenshot({ path: `test-results/admin-dashboard-${before ? "before" : "after"}-${width}.png`, fullPage: true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    if (!before && width === 1440) expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(1800);
  }
  if (!before) {
    await expect(page.getByRole("tab", { name: "Mon espace de travail" })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("heading", { name: "Planning sélectionné pour aujourd’hui" })).toBeVisible();
    await expect(page.getByText("Aucun planning partagé disponible.", { exact: false })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Missions en cours", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Journal existant" }).click();
    await expect(page.locator("body")).toHaveAttribute("data-navigation", "/dashboard/admin/developpement?vue=journal");
    await page.getByRole("link", { name: "Bibliothèque de prompts", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Bibliothèque de prompts existante" })).toBeVisible();
    await page.getByRole("link", { name: "Configurations et lancement", exact: true }).click();
    await page.getByText("Checklist de lancement du Master Plan", { exact: true }).click();
    await expect(page.getByText(/Configurer la protection de la branche master/)).toBeVisible();
    await page.getByText(/^Détails et outil proposé/).first().click();
    await page.getByLabel("Outil proposé pour PLS-DEV-010", { exact: true }).selectOption("Ollama");
    await expect(page.getByText("Détails et outil proposé · Ollama", { exact: true })).toBeVisible();
    await page.getByRole("tab", { name: "Activité de la plateforme" }).click();
    await expect(page.getByRole("heading", { name: "Activité de la plateforme", exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: /Utilisateurs/ }).first()).toHaveAttribute("href", "/dashboard/admin/utilisateurs");
    await expect(page.getByText("Données partiellement indisponibles", { exact: true })).toBeVisible();
    await expect(page.locator('[aria-label="Synthèse de la plateforme"]').getByText("Indisponible", { exact: true })).toHaveCount(4);
    await page.getByText("Analyses détaillées existantes", { exact: true }).click();
    await expect(page.getByText(/^Analyses agrégées indisponibles/)).toBeVisible();
    await page.getByText("Analyses détaillées existantes", { exact: true }).click();
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 900 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await page.screenshot({ path: `test-results/admin-platform-after-${width}.png`, fullPage: true });
    }
    overviewReady = true;
    await page.getByRole("button", { name: "Actualiser les données" }).click();
    await expect(page.locator('[aria-label="Synthèse de la plateforme"]').getByRole("link", { name: "Utilisateurs 3", exact: true })).toBeVisible();
    await page.getByText("Analyses détaillées existantes", { exact: true }).click();
    await expect(page.getByRole("button", { name: "7 jours", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "7 jours", exact: true }).click();
    await expect(page.getByRole("button", { name: "7 jours", exact: true })).toHaveAttribute("data-active", "true");
    await expect(page.getByRole("button", { name: "7 jours", exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Voir tout", exact: true }).first()).toHaveAttribute("href", "/dashboard/admin/utilisateurs");
    overviewComplete = false;
    await page.getByRole("button", { name: "Actualiser les données" }).click();
    await expect(page.locator('[aria-label="Synthèse de la plateforme"]').getByText("Indisponible", { exact: true })).toHaveCount(4);
    await expect(page.getByText(/^Analyses agrégées indisponibles/)).toBeVisible();
    await page.getByRole("tab", { name: "Mon espace de travail" }).click();
    await expect(page.getByRole("heading", { name: "Aujourd’hui, sur PlanetLS", exact: true })).toBeVisible();
    await expect(page.getByText("Détails et outil proposé · Ollama", { exact: true })).toBeVisible();
  }
  expect(errors).toEqual([]);
  expect(methods.every(method => method === "GET")).toBe(true);
});
