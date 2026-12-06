import { test, expect } from "@playwright/test";
import { createRequire } from "node:module";
const { renderDailyPilot } = createRequire(import.meta.url)("./daily-pilot-render.cjs") as { renderDailyPilot: () => string };

test("pilotage quotidien : rendu réel desktop, tablette et mobile sans service distant", async ({ page }) => {
  await page.route("**/*", route => route.abort());
  await page.setContent(renderDailyPilot());
  for (const width of [1440, 768, 390]) {
    await page.setViewportSize({ width, height: 1000 });
    await expect(page.getByRole("heading", { name: "Aujourd’hui, sur PlanetLS" })).toBeVisible();
    await expect(page.getByText("NO-GO bêta", { exact: true })).toBeVisible();
    await expect(page.getByLabel("Priorité personnelle")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Aucune actualité disponible." })).toHaveCount(0);
    await expect(page.getByText("Aucune actualité disponible.", { exact: true })).toHaveCount(5);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: `test-results/daily-pilot-${width}.png`, fullPage: true });
  }
  await page.getByText("Checklist de lancement du Master Plan", { exact: true }).click();
  await expect(page.getByText(/Configurer la protection de la branche master/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Pilotage et stratégies" })).toHaveAttribute("href", "/dashboard/admin/pilotage");
});
