import { test, expect, type Page, type BrowserContext } from "@playwright/test";
import { encode } from "next-auth/jwt";

async function fixtures(page: Page, context: BrowserContext) {
  const user = { id: "11111111-1111-4111-8111-111111111111", role: "provider", firstName: "Camille", email: "provider@example.test" };
  const token = await encode({ secret: "provider-finance-fixture-secret", salt: "authjs.session-token", token: { ...user, sub: user.id }, maxAge: 3600 });
  await context.addCookies([{ name: "authjs.session-token", value: token, domain: "127.0.0.1", path: "/", httpOnly: true }]);
  const state = { mode: "ready", requests: [] as string[], errors: [] as string[] };
  page.on("pageerror", error => state.errors.push(error.message));
  await context.route("**/*", async route => {
    const url = new URL(route.request().url());
    if (url.hostname !== "127.0.0.1") return route.abort();
    if (!url.pathname.startsWith("/api/")) return route.continue();
    expect(route.request().method()).toBe("GET");
    state.requests.push(url.pathname + url.search);
    if (url.pathname === "/api/weather") return route.fulfill({ status: 503, json: {} });
    if (url.pathname === "/api/auth/session") return route.fulfill({ json: { user, expires: "2099-01-01T00:00:00Z" } });
    if (url.pathname === "/api/profiles/current") return route.fulfill({ json: user });
    if (url.pathname === "/api/invoices") {
      if (state.mode === "error") return route.fulfill({ status: 500, json: { error: "private-diagnostic-must-not-leak" } });
      if (state.mode === "forbidden") return route.fulfill({ status: 403, json: {} });
      if (state.mode === "malformed") return route.fulfill({ json: { subscription: {}, events: [] } });
      if (state.mode === "loading") await new Promise(resolve => setTimeout(resolve, 1500));
      const base = { total_amount: 100, paid_amount: 0, balance_amount: 100, currency: "EUR", created_at: "2026-12-01", due_date: "2026-12-04", paid_at: null };
      return route.fulfill({ json: state.mode === "empty" ? [] : state.mode === "many" ?
        Array.from({ length: 12 }, (_, index) => ({ ...base, id: `page-${index}`, invoice_number: `PAGE-${index}`, status: "issued" })) : [
        { ...base, id: "issued", invoice_number: "FAC-EUR", status: "issued" },
        { ...base, id: "partial", invoice_number: "FAC-PARTIELLE", status: "partially_paid", paid_amount: 40, balance_amount: 60, paid_at: "2026-12-02" },
        { ...base, id: "paid", invoice_number: "FAC-USD", status: "paid", paid_amount: 100, balance_amount: 0, currency: "USD" },
        { ...base, id: "zero", invoice_number: "FAC-ZERO", status: "issued", total_amount: 0, balance_amount: 0 },
        { ...base, id: "missing", invoice_number: "FAC-INCONNUE", status: "issued", total_amount: null, paid_amount: null, balance_amount: null, currency: "GBP" },
        { ...base, id: "currency", invoice_number: "FAC-SANS-DEVISE", status: "issued", currency: null },
        { ...base, id: "draft", invoice_number: "BROUILLON-999", status: "draft", total_amount: 9999 },
        { ...base, id: "canceled", invoice_number: "ANNULEE-999", status: "canceled" },
      ] });
    }
    return route.fulfill({ json: url.pathname.includes("conversations") ? { items: [] } : [] });
  });
  return state;
}

test("Artisan : factures, devises, zéros, filtres et rendu desktop/mobile en lecture seule", async ({ page, context }) => {
  const state = await fixtures(page, context);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/dashboard/provider/finances/overview");
  await expect(page.getByRole("heading", { level: 1, name: "Suivi financier des prestations" })).toBeVisible();
  const table = page.getByRole("table");
  await expect(table.locator("tbody tr")).toHaveCount(6);
  await expect(table.getByText("BROUILLON-999")).toHaveCount(0);
  await expect(table.getByText("ANNULEE-999")).toHaveCount(0);
  await expect(page.getByText("Devise non renseignée", { exact: true })).toBeVisible();
  await expect(page.getByText(/Indisponible \(GBP\)/)).toHaveCount(3);
  const zero = table.locator("tbody tr").filter({ hasText: "FAC-ZERO" });
  await expect(zero.getByText(/0,00/)).toHaveCount(3);
  await expect(table.locator("tbody tr").filter({ hasText: "FAC-INCONNUE" }).getByText("Indisponible", { exact: true })).toHaveCount(3);
  expect(state.requests).toContain("/api/invoices?limit=200");
  await page.getByLabel("Afficher les factures", { exact: true }).selectOption("recorded");
  await expect(table.locator("tbody tr")).toHaveCount(2);
  await page.getByRole("button", { name: "Réinitialiser", exact: true }).click();
  await page.getByLabel("Rechercher une facture", { exact: true }).fill("FAC-EUR");
  await expect(table.locator("tbody tr")).toHaveCount(1);
  await expect(table.getByRole("link", { name: "Consulter" })).toHaveAttribute("href", "/api/invoices/issued/document");
  await page.getByRole("button", { name: "Réinitialiser", exact: true }).click();
  await page.screenshot({ path: "test-results/provider-finance-desktop.png", fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(table.getByText("FAC-EUR")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(await table.locator("caption").evaluate(element => element.getBoundingClientRect().width)).toBeGreaterThan(300);
  await page.screenshot({ path: "test-results/provider-finance-mobile.png", fullPage: true });
  state.mode = "many";
  await page.reload();
  await expect(table.locator("tbody tr")).toHaveCount(10);
  await page.getByRole("button", { name: "Suivant", exact: true }).click();
  await expect(table.locator("tbody tr")).toHaveCount(2);
  expect(state.requests.some(path => /billing\/history|checkout|interventions|quotes/.test(path))).toBe(false);
  expect(state.errors).toEqual([]);
});

test("Artisan : chargement, erreur, refus, réponse invalide, reprise et absence de données", async ({ page, context }) => {
  const state = await fixtures(page, context);
  state.mode = "loading";
  await page.goto("/dashboard/provider/finances/overview");
  await expect(page.getByText("Chargement des factures de prestations…", { exact: true })).toBeVisible();
  await expect(page.getByRole("table").locator("tbody tr")).toHaveCount(6);
  for (const mode of ["error", "forbidden", "malformed"]) {
    state.mode = mode;
    await page.reload();
    await expect(page.getByText("Suivi financier indisponible", { exact: true })).toBeVisible();
    await expect(page.getByRole("table")).toHaveCount(0);
    await expect(page.getByText("private-diagnostic-must-not-leak")).toHaveCount(0);
    state.mode = "ready";
    await page.getByRole("button", { name: "Réessayer", exact: true }).click();
    await expect(page.getByRole("table").locator("tbody tr")).toHaveCount(6);
  }
  state.mode = "empty";
  await page.reload();
  await expect(page.getByText("Aucune facture émise exploitable n’a été transmise pour ce suivi.")).toBeVisible();
  expect(state.errors).toEqual([]);
});
