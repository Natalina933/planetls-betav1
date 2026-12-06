import { expect, test, type Page } from "@playwright/test";
import { loginWorkspace } from "./helpers/workspace";

async function loginAdmin(page: Page) {
  await loginWorkspace(page, page.request, "admin");
}

test("admin dashboard remains readable across reference viewports", async ({ page }) => {
  const relevantConsoleErrors: string[] = [];

  page.on("console", (message) => {
    if (message.type() !== "error") return;
    if (/same key|hydration|Minified React error/i.test(message.text())) {
      relevantConsoleErrors.push(message.text());
    }
  });

  await loginAdmin(page);
  await page.goto("/dashboard/admin", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "Administration", exact: true })).toBeVisible();
  await page.getByRole("tab", { name: "Activité de la plateforme" }).click();
  await page.getByText("Analyses détaillées existantes", { exact: true }).click();
  const sidebar = page.getByRole("complementary", { name: "Sidebar", exact: true, includeHidden: true });
  const menu = page.getByRole("button", { name: "Ouvrir ou fermer le menu", exact: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(sidebar.getByRole("link", { name: "Vue plateforme", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(sidebar.getByRole("link", { name: "Utilisateurs", exact: true })).toHaveAttribute("href", "/dashboard/admin/utilisateurs");
  await expect(sidebar.getByRole("link", { name: "Contrôle détaillé", exact: true })).toHaveAttribute("href", "/dashboard/admin/controle");
  await expect(sidebar.locator('[aria-current="page"]')).toHaveCount(1);
  await expect(menu).toHaveAttribute("aria-expanded", "true");
  await menu.press("Enter");
  await expect(menu).toHaveAttribute("aria-expanded", "false");
  await menu.press("Enter");
  await expect(menu).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("button", { name: "7 jours" })).toBeVisible();
  await expect(page.getByRole("button", { name: "30 jours" })).toHaveAttribute("data-active", "true");
  await expect(page.getByRole("button", { name: "90 jours" })).toBeVisible();
  await expect(page.locator("table")).toHaveCount(3);

  await page.getByRole("button", { name: "7 jours" }).click();
  await expect(page.getByRole("button", { name: "7 jours" })).toHaveAttribute("data-active", "true");
  await page.getByRole("button", { name: "Artisans" }).click();
  await expect(page.getByRole("button", { name: "Artisans" })).toHaveAttribute("data-active", "true");

  for (const viewport of [
    { name: "desktop", width: 1600, height: 1000 },
    { name: "laptop", width: 1366, height: 768 },
    { name: "tablet", width: 768, height: 1024 },
    { name: "mobile", width: 390, height: 844 },
  ]) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.getByRole("heading", { name: "Administration", exact: true })).toBeVisible();
    await page.getByRole("tab", { name: "Activité de la plateforme" }).click();
    await page.getByText("Analyses détaillées existantes", { exact: true }).click();
    await expect(page.locator("table").first()).toBeVisible();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
      .toBeTruthy();
    await page.screenshot({ path: `test-results/admin-dashboard-${viewport.name}.png`, fullPage: true });
  }

  expect(relevantConsoleErrors).toEqual([]);
});
