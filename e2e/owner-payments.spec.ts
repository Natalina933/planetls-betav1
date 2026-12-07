import { test, expect, type Page, type BrowserContext } from "@playwright/test";
import { encode } from "next-auth/jwt";

async function fixtures(page: Page, context: BrowserContext) {
  const user = { id: "11111111-1111-4111-8111-111111111111", role: "owner", firstName: "Camille", email: "owner@example.test" };
  const token = await encode({ secret: "owner-payments-fixture-secret", salt: "authjs.session-token", token: { ...user, sub: user.id }, maxAge: 3600 });
  await context.addCookies([{ name: "authjs.session-token", value: token, domain: "127.0.0.1", path: "/", httpOnly: true }]);
  await page.clock.install({ time: new Date("2026-12-05T12:00:00+01:00") });
  const state = { mode: "ready", requests: [] as string[], errors: [] as string[] };
  page.on("pageerror", error => state.errors.push(error.message));
  await context.route("**/*", async route => {
    const url = new URL(route.request().url());
    if (url.hostname !== "127.0.0.1") return route.abort();
    if (!url.pathname.startsWith("/api/")) return route.continue();
    expect(route.request().method()).toBe("GET");
    state.requests.push(url.pathname + url.search);
    if (url.pathname === "/api/weather") return route.fulfill({ status: 503, json: { error: "Météo indisponible dans cette recette isolée" } });
    if (url.pathname === "/api/auth/session") return route.fulfill({ json: { user, expires: "2099-01-01T00:00:00Z" } });
    if (url.pathname === "/api/profiles/current") return route.fulfill({ json: user });
    if (url.pathname === "/api/invoices") {
      if (state.mode === "error") return route.fulfill({ status: 500, json: { error: "private-diagnostic-must-not-leak" } });
      if (state.mode === "forbidden") return route.fulfill({ status: 403, json: {} });
      if (state.mode === "malformed") return route.fulfill({ json: { items: [] } });
      if (state.mode === "loading") await new Promise(resolve => setTimeout(resolve, 1200));
      const base = { total_amount: 100, paid_amount: 0, balance_amount: 100, currency: "EUR", created_at: "2026-12-01", due_date: "2026-12-04", metadata: { housing_name: "Villa Émeraude" } };
      return route.fulfill({ json: state.mode === "empty" ? [] : state.mode === "many" ?
        Array.from({ length: 12 }, (_, index) => ({ ...base, id: `page-${index}`, invoice_number: `PAGE-${index}`, status: "issued" })) : [
        { ...base, id: "issued", invoice_number: "FAC-001", status: "issued" },
        { ...base, id: "partial", invoice_number: "FAC-002", status: "partially_paid", paid_amount: 40, balance_amount: 60, paid_at: "2026-12-02" },
        { ...base, id: "paid", invoice_number: "FAC-003", status: "paid", paid_amount: 100, balance_amount: 0, currency: "USD" },
        { ...base, id: "draft", invoice_number: "BROUILLON-999", status: "draft", total_amount: 9999 },
        { ...base, id: "canceled", invoice_number: "ANNULÉE-999", status: "canceled" },
      ] });
    }
    return route.fulfill({ json: url.pathname.includes("conversations") ? { items: [] } : [] });
  });
  return state;
}

test("Règlements : données, filtres, historique et rendu desktop/mobile sans mutation", async ({ page, context }) => {
  const state = await fixtures(page, context);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/dashboard/owner/reglement");
  await expect(page.getByRole("heading", { level: 1, name: "Mes règlements" })).toBeVisible();
  const table = page.getByRole("table");
  await expect(table.locator("tbody tr")).toHaveCount(3);
  await expect(table.getByText("BROUILLON-999")).toHaveCount(0);
  await expect(table.getByText("ANNULÉE-999")).toHaveCount(0);
  await expect(page.getByText("PlanetLS n’encaisse pas vos prestations.", { exact: false })).toBeVisible();
  expect(state.requests).toContain("/api/invoices?limit=200&requireAvailability=true");
  await page.getByLabel("Afficher", { exact: true }).selectOption("recorded");
  await expect(table.locator("tbody tr")).toHaveCount(2);
  await expect(table.getByText("FAC-002")).toBeVisible();
  await page.getByLabel("Afficher", { exact: true }).selectOption("due");
  await expect(table.locator("tbody tr")).toHaveCount(2);
  await page.getByLabel("Recherche", { exact: true }).fill("FAC-001");
  await expect(table.locator("tbody tr")).toHaveCount(1);
  await expect(table.getByRole("link", { name: "Consulter" })).toHaveAttribute("href", "/api/invoices/issued/document");
  await page.getByRole("button", { name: "Réinitialiser", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(table.locator("tbody tr")).toHaveCount(3);
  await page.screenshot({ path: "test-results/owner-payments-desktop.png", fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(table.getByText("FAC-001")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByLabel("Afficher", { exact: true }).selectOption("overdue");
  await expect(table.locator("tbody tr")).toHaveCount(2);
  await page.screenshot({ path: "test-results/owner-payments-mobile.png", fullPage: true });
  state.mode = "many";
  await page.reload();
  await expect(table.locator("tbody tr")).toHaveCount(10);
  await page.getByRole("button", { name: "Suivant", exact: true }).click();
  await expect(table.locator("tbody tr")).toHaveCount(2);
  await page.getByRole("button", { name: "Précédent", exact: true }).click();
  await expect(table.locator("tbody tr")).toHaveCount(10);
  expect(state.requests.some(path => path.includes("checkout") || path.includes("/status"))).toBe(false);
  expect(state.errors).toEqual([]);
});

test("Règlements : chargement, erreur, refus, reprise et absence de données", async ({ page, context }) => {
  const state = await fixtures(page, context);
  state.mode = "loading";
  await page.goto("/dashboard/owner/reglement");
  await expect(page.getByText("Chargement de vos règlements…", { exact: true })).toBeVisible();
  await expect(page.getByRole("table").locator("tbody tr")).toHaveCount(3);
  for (const mode of ["error", "forbidden", "malformed"]) {
    state.mode = mode;
    await page.reload();
    await expect(page.getByText("Règlements indisponibles", { exact: true })).toBeVisible();
    await expect(page.getByRole("table")).toHaveCount(0);
    await expect(page.getByText("private-diagnostic-must-not-leak")).toHaveCount(0);
    state.mode = "ready";
    await page.getByRole("button", { name: "Réessayer", exact: true }).click();
    await expect(page.getByRole("table").locator("tbody tr")).toHaveCount(3);
  }
  state.mode = "empty";
  await page.reload();
  await expect(page.getByText("Aucune facture émise exploitable n’a été transmise pour ce suivi.")).toBeVisible();
  expect(state.errors).toEqual([]);
});
