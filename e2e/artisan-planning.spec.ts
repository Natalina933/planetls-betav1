import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

const path = "/dashboard/provider/planning";
let state: Awaited<ReturnType<BrowserContext["storageState"]>>;

async function login(page: Page, role: "provider" | "owner" | "concierge" = "provider") {
  await page.goto("/login");
  const name = { provider: "Artisan", owner: "Propriétaire", concierge: "Conciergerie" }[role];
  await page.getByRole("button", { name: new RegExp(`^${name}`) }).click();
  await expect.poll(async () => (await page.locator("#password").inputValue()).length > 0).toBe(true);
  await page.getByRole("button", { name: "Se connecter", exact: true }).click();
  await page.waitForURL(`**/dashboard/${role}`, { waitUntil: "domcontentloaded", timeout: 120_000 });
  expect(await page.evaluate(async (expectedRole) => (await (await fetch("/api/auth/session")).json())?.user?.role === expectedRole, role)).toBe(true);
}

test.beforeAll(async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, viewport: { width: 1440, height: 1000 } });
  try { const page = await context.newPage(); page.setDefaultTimeout(120_000); await login(page); state = await context.storageState(); }
  finally { await context.close(); }
});
test.beforeEach(async ({ context, page }) => { await context.addCookies(state.cookies); page.setDefaultTimeout(60_000); });

async function openPlanning(page: Page) {
  const ready = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/profiles/current").catch(() => null);
  await page.goto(path);
  const response = await ready;
  expect(response?.status()).toBe(200);
  await response!.finished();
}

const rows = [
  { id: "fixture-future", title: "Visite de test à venir", status: "pending", scheduled_start: "2030-01-31T09:00:00+01:00", scheduled_end: "2030-01-31T10:00:00+01:00" },
  { id: "fixture-multi", title: "Travaux de test sur plusieurs jours", status: "in_progress", scheduled_start: "2030-01-30T22:00:00+01:00", scheduled_end: "2030-02-02T00:00:00+01:00" },
  { id: "fixture-closed", title: "Intervention clôturée de test", status: "completed", scheduled_start: "2030-01-31T11:00:00+01:00", scheduled_end: "2030-01-31T12:00:00+01:00" },
  { id: "fixture-fourth", title: "Autre intervention de test", status: "accepted", scheduled_start: "2030-01-31T14:00:00+01:00", scheduled_end: "2030-01-31T15:00:00+01:00" },
].map((row) => ({ ...row, priority: "normal", location_label: "Lieu fictif", created_at: "2026-11-29T12:00:00Z", metadata: {} }));
const payload = { items: rows, summary: { total: rows.length, in_progress: 1, pending: 1, completed: 1 } };

test("données isolées : périodes, date conservée, chevauchement et bonne fiche", async ({ page }) => {
  await page.route("**/api/provider/interventions", (route) => route.fulfill({ json: payload }));
  await openPlanning(page);
  await expect(page.getByRole("link", { name: rows[0].title, exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: rows[2].title, exact: true })).toHaveCount(0);
  const month = page.getByRole("button", { name: "Mois", exact: true });
  await month.focus(); await page.keyboard.press("Enter");
  await expect(month).toHaveAttribute("aria-pressed", "true");
  await page.getByLabel("Date du planning").fill("2030-01-31");
  await expect(page.locator("#planning-period")).toHaveText("janvier 2030");
  const day = page.getByRole("region", { name: "Interventions du jour sélectionné" });
  await expect(day.getByRole("link")).toHaveCount(4);
  await expect(page.getByRole("button", { name: /^Voir les 4 interventions/ })).toBeVisible();
  await page.getByRole("button", { name: "Mois suivant", exact: true }).click();
  await expect(page.getByLabel("Date du planning")).toHaveValue("2030-02-28");
  await page.getByRole("button", { name: "Semaine", exact: true }).press("Enter");
  await expect(page.getByLabel("Date du planning")).toHaveValue("2030-02-28");
  await page.getByRole("button", { name: "Semaine précédente" }).click();
  await expect(page.getByLabel("Date du planning")).toHaveValue("2030-02-21");
  await page.getByLabel("Date du planning").fill("2030-02-01");
  await page.getByRole("button", { name: "Mois", exact: true }).click();
  await expect(day.getByRole("link", { name: rows[1].title, exact: true })).toBeVisible();
  await page.getByLabel("Date du planning").fill("2030-02-02");
  await expect(day.getByRole("link")).toHaveCount(0);
  await page.getByRole("button", { name: "Aujourd’hui", exact: true }).click();
  const today = await page.evaluate(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; });
  await expect(page.getByLabel("Date du planning")).toHaveValue(today);
  await page.getByRole("button", { name: "Prioritaire", exact: true }).click();
  const target = page.getByRole("link", { name: rows[0].title, exact: true });
  await expect(target).toHaveAttribute("href", "/dashboard/provider/interventions?intervention=fixture-future#liste-interventions");
  await target.focus(); await expect(target).toBeFocused(); await target.press("Enter");
  await expect(page).toHaveURL(/interventions\?intervention=fixture-future#liste-interventions$/);
  await expect(page.locator("#liste-interventions").getByRole("heading", { name: rows[0].title })).toBeVisible();
});

test("données isolées : chargement, erreur sans compteurs fictifs, réessai et calendrier vide utilisable", async ({ page }) => {
  let mode = "error";
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  await page.route("**/api/provider/interventions", async (route) => {
    await gate;
    return mode === "error" ? route.fulfill({ status: 503, json: { error: "Fixture indisponible" } }) : route.fulfill({ json: { items: [], summary: { total: 0, in_progress: 0, pending: 0, completed: 0 } } });
  });
  await openPlanning(page);
  await expect(page.getByText("Chargement du planning…", { exact: true })).toBeVisible();
  release();
  await expect(page.getByRole("alert").filter({ hasText: "Impossible de charger le planning" })).toBeVisible();
  await expect(page.getByLabel("Résumé du planning")).toHaveCount(0);
  mode = "empty";
  await page.getByRole("button", { name: "Réessayer", exact: true }).press("Enter");
  await expect(page.getByText("Planning vide", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Mois", exact: true }).click();
  await page.getByLabel("Date du planning").fill("2030-12-31");
  await page.getByRole("button", { name: "Mois suivant" }).click();
  await expect(page.getByLabel("Date du planning")).toHaveValue("2031-01-31");
  await expect(page.getByText("Aucune intervention pour cette date.", { exact: true })).toBeVisible();
});

test("données isolées : 390/768/1440, quatre thèmes, focus visible et navigation mobile", async ({ page }, testInfo) => {
  await page.route("**/api/provider/interventions", (route) => route.fulfill({ json: payload }));
  await openPlanning(page);
  for (const theme of ["light", "sepia", "art-deco", "mucha-dark"]) {
    const labels: Record<string, string> = { light: "Mode clair", sepia: "Sepia 1900", "art-deco": "Art Deco", "mucha-dark": "Mucha Nocturne" };
    await page.getByRole("button", { name: "Changer de thème", exact: true }).click();
    await page.getByRole("button", { name: `Sélectionner thème ${labels[theme]}`, exact: true }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    for (const width of [390, 768, 1440]) {
      await page.setViewportSize({ width, height: 1000 });
      for (const view of ["Semaine", "Mois"]) {
        const button = page.getByRole("button", { name: view, exact: true });
        await button.focus(); await page.keyboard.press("Enter");
        await page.getByLabel("Date du planning").fill("2030-01-31");
        await page.getByLabel("Date du planning").focus();
        expect(await page.getByLabel("Date du planning").evaluate((element) => getComputedStyle(element).outlineStyle !== "none")).toBe(true);
        if (theme === "mucha-dark") {
          const dark = await page.locator('[data-dashboard-theme="artisan-planning"]').evaluate((element) => getComputedStyle(element).getPropertyValue("--ds-color-surface").trim() === "#231b16");
          expect(dark).toBe(true);
          const headingColor = await page.getByRole("heading", { name: "Planning des interventions", exact: true }).evaluate((element) => getComputedStyle(element).color);
          expect(headingColor).toBe("rgb(244, 236, 227)");
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        await page.screenshot({ path: testInfo.outputPath(`${theme}-${width}-${view === "Mois" ? "month" : "week"}.png`), fullPage: true });
      }
    }
  }
  await page.setViewportSize({ width: 390, height: 1000 });
  await page.getByRole("button", { name: "Ouvrir ou fermer le menu" }).click();
  const sidebar = page.getByRole("complementary", { name: "Sidebar" });
  const link = sidebar.getByRole("link", { name: "Planning", exact: true });
  await expect(link).toHaveAttribute("href", path); await link.focus(); await expect(link).toBeFocused();
  await page.keyboard.press("Escape"); await expect(sidebar).toHaveAttribute("inert", "");
});

test("STAGING RÉEL : navigation, trois interventions autorisées, fiche, alias et déconnexion", async ({ page, context }) => {
  page.setDefaultTimeout(45_000);
  await page.setViewportSize({ width: 1440, height: 1000 });
  const fixtures = JSON.parse(readFileSync(".next-dev-cloud/artisan-01/fixtures.json", "utf8")) as { fixtures: Array<{ key: string; id: string; title: string }> };
  await page.goto("/dashboard/provider");
  await expect(page.getByRole("article", { name: /Interventions à venir · 1 · 1 aujourd'hui/ })).toBeVisible();
  const sidebar = page.getByRole("complementary", { name: "Sidebar" });
  const group = sidebar.getByRole("button", { name: "Interventions", exact: true });
  if (await group.getAttribute("aria-expanded") !== "true") await group.click();
  await sidebar.getByRole("link", { name: "Planning", exact: true }).click();
  console.log("Staging : accès au planning par la sidebar.");
  await expect(page).toHaveURL(new RegExp(`${path}$`));
  const response = await context.request.get("/api/provider/interventions");
  expect(response.status()).toBe(200);
  const payload = await response.json();
  expect(fixtures.fixtures.every((row) => payload.items.some((item: { id: string }) => item.id === row.id))).toBe(true);
  const future = fixtures.fixtures.find((row) => row.key === "future")!;
  const multi = fixtures.fixtures.find((row) => row.key === "multi")!;
  const past = fixtures.fixtures.find((row) => row.key === "past")!;
  await expect(page.getByRole("link", { name: future.title, exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: past.title, exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Semaine", exact: true }).click();
  await page.getByLabel("Date du planning").fill("2026-11-30");
  await expect(page.getByRole("link", { name: multi.title, exact: true }).first()).toBeVisible();
  await page.getByRole("button", { name: "Mois", exact: true }).click();
  await expect(page.getByLabel("Date du planning")).toHaveValue("2026-11-30");
  const day = page.getByRole("region", { name: "Interventions du jour sélectionné" });
  await expect(day.getByRole("link", { name: multi.title, exact: true })).toBeVisible();
  await day.getByRole("link", { name: future.title, exact: true }).click();
  await expect(page.locator("#liste-interventions").getByRole("heading", { name: future.title, exact: true })).toBeVisible();
  console.log("Staging : vues peuplées et fiche intervention vérifiées.");
  await page.goto("/dashboard/artisan/planning"); await expect(page).toHaveURL(new RegExp(`${path}$`));
  const profileReady = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/profiles/current").catch(() => null);
  await page.goto("/dashboard/artisan"); await expect(page).toHaveURL(new RegExp(`${path}$`));
  const loadedProfile = await profileReady; if (loadedProfile) await loadedProfile.finished();
  console.log("Staging : alias canoniques vérifiés.");
  await page.getByRole("button", { name: /^Menu du compte de/ }).click();
  await page.getByRole("menuitem", { name: "Se déconnecter", exact: true }).click();
  await page.waitForURL((url) => ["/", "/home", "/login"].includes(url.pathname), { waitUntil: "domcontentloaded" });
  expect((await (await context.request.get("/api/auth/session")).json())?.user ?? null).toBe(null);
  expect((await context.request.get("/api/provider/interventions")).status()).toBe(401);
  console.log("Staging : déconnexion Artisan vérifiée.");
  for (const role of ["owner", "concierge"] as const) {
    await login(page, role);
    expect((await context.request.get("/api/provider/interventions")).status()).toBe(403);
    const denied = await context.request.get(path, { maxRedirects: 0 });
    expect(denied.status()).toBe(307);
    expect(new URL(denied.headers().location, page.url()).pathname).toBe(`/dashboard/${role}`);
    await page.goto("/api/auth/session");
    await context.clearCookies();
  }
});
