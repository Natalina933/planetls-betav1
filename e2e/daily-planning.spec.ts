import { test, expect } from "@playwright/test";
import { createRequire } from "node:module";
const { buildAdminUx } = createRequire(import.meta.url)("./admin-dashboard-ux-render.cjs") as { buildAdminUx: (before: boolean, daily: boolean) => { html: string; script: string } };

for (const width of [1440, 390]) test(`planning temporaire interactif ${width}px sans réseau`, async ({ page }) => {
  await page.route("**/*", route => route.abort());
  const fixture = buildAdminUx(false, true);
  await page.route("https://planetls.test/", route => route.fulfill({ contentType: "text/html", body: fixture.html }));
  await page.setViewportSize({ width, height: 1000 });
  await page.goto("https://planetls.test/");
  // Secure local origin also supplies crypto.randomUUID; all requests stay aborted.
  await page.addScriptTag({ content: fixture.script });
  await expect(page.getByText(/Aperçu local temporaire/)).toBeVisible();
  const add = async (title: string) => {
    await page.getByLabel("Tâche personnelle", { exact: true }).fill(title);
    await page.getByRole("button", { name: "Ajouter la tâche personnelle" }).click();
    return page.locator("li").filter({ has: page.getByRole("heading", { name: title, exact: true }) });
  };
  const assign = async (title: string, actor: string, scope: string) => {
    const form = page.getByRole("form", { name: `Affectation de ${title}` });
    await form.getByLabel("Agent ou personne").selectOption(actor);
    await form.getByLabel("Périmètres déclarés").fill(scope);
    await form.getByRole("button").click();
  };
  const transition = async (title: string, status: string) => {
    const form = page.getByRole("form", { name: `Statut de ${title}` });
    await form.getByLabel("Nouveau statut quotidien").selectOption(status);
    await form.getByRole("button").click();
  };
  const first = await add("Tâche Alpha");
  await expect(first).toContainText("P2 · Normale");
  await assign("Tâche Alpha", "Codex", "src/planning/");
  await transition("Tâche Alpha", "in_progress");
  await add("Tâche Beta");
  await assign("Tâche Beta", "Cline", "src/planning/file.ts");
  await expect(page.getByRole("alert")).toContainText("incompatible");
  await expect(page.getByRole("alert")).toContainText("Tâche Alpha");
  await assign("Tâche Beta", "Ollama", "docs/guide.md");
  await assign("Tâche Beta", "Nat", "docs/guide.md");
  await assign("Tâche Beta", "ChatGPT/Doty", "docs/guide.md");
  await transition("Tâche Beta", "in_progress");
  await expect(page.getByRole("status").first()).toContainText("2 en cours");
  await transition("Tâche Alpha", "review");
  await transition("Tâche Alpha", "completed");
  await expect(page.getByRole("status").first()).toContainText("1 terminée");
  await transition("Tâche Beta", "blocked");
  await expect(page.getByRole("alert")).toContainText("Motif de blocage requis");
  const betaStatus = page.getByRole("form", { name: "Statut de Tâche Beta" });
  await betaStatus.getByLabel("Motif de blocage").fill("Attente locale");
  await betaStatus.getByRole("button").click();
  await expect(page.getByRole("status").first()).toContainText("1 bloquée");
  await page.getByRole("button", { name: /^Sélectionner / }).first().click();
  const official = page.locator("li").filter({ hasText: "Dépendances non terminées ou inconnues" }).filter({ hasText: "Statut officiel :" }).first();
  const title = await official.getByRole("heading").innerText();
  const before = await official.getByText(/Statut officiel :/).innerText();
  await assign(title, "Nat", "");
  await transition(title, "in_progress");
  await expect(page.getByRole("alert")).toContainText("dépendance ou blocage officiel");
  await expect(official.getByText(/Statut officiel :/)).toHaveText(before);
  await page.getByText("Aperçu du report au prochain jour de travail", { exact: true }).click();
  await page.getByRole("button", { name: "Prévisualiser le report" }).click();
  await expect(page.getByText(/Simulation vers le/)).toContainText("2 tâche(s)");
  await expect(page.getByText(/Données en mémoire uniquement/)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: `test-results/daily-planning-${width}.png`, fullPage: true });
  await page.reload();
  await page.addScriptTag({ content: fixture.script });
  await expect(page.getByRole("status").first()).toContainText("0 tâche(s)");
});
