import { test as base, expect, type Locator, type Page } from "@playwright/test";
import { encode } from "next-auth/jwt";
import sharp from "sharp";

const test = base.extend<{ workspaceRole: "concierge" | "provider" }>({
  workspaceRole: ["concierge", { option: true }],
});

const sections = [
  "Opérations",
  "Relations et communication",
  "Réseau et collaborations",
  "Stocks et ressources",
  "Services et commercial",
  "Gestion de l’activité",
  "Compte et assistance",
];
const conciergePath = "/dashboard/concierge";
const getSidebar = (page: Page) => page.getByRole("complementary", { name: "Sidebar", exact: true, includeHidden: true });
const getFavorites = (sidebar: Locator) => sidebar.getByRole("region", { name: "Mes favoris", exact: true });
const getMenuButton = (page: Page) => page.getByRole("button", { name: "Ouvrir ou fermer le menu", exact: true });
const getGroup = (sidebar: Locator, name: string) => sidebar.getByRole("button", { name: new RegExp(`^${name}(?:$|\\s)`) });
const getLink = (sidebar: Locator, name: string) => sidebar.getByRole("link", { name, exact: true });
const getModeButton = (page: Page, mode: "simple" | "standard" | "expert") =>
  page.getByRole("group", { name: "Mode d'affichage" }).getByRole("button", {
    name: new RegExp(`^${mode === "simple" ? "Simplifié" : mode === "standard" ? "Standard" : "Expert"}`),
  });

async function openGroups(sidebar: Locator) {
  for (const section of sections) {
    const group = getGroup(sidebar, section);
    await expect(group).toBeVisible();
    if (await group.getAttribute("aria-expanded") === "false") await group.click();
  }
}

test("P2-06 : une lecture en échec ne produit ni compteurs ni état vide", async ({ page }) => {
  let unavailable = true;
  await page.route("**/api/missions?**", route => unavailable
    ? route.fulfill({ status: 503, json: { error: "Interventions indisponibles" } })
    : route.fulfill({ json: [] }));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/dashboard/concierge/missions");
  await expect(page.getByRole("alert").filter({ hasText: "Interventions indisponibles" })).toBeVisible();
  await expect(page.getByLabel("Indicateurs des interventions")).toHaveCount(0);
  const empty = page.getByRole("status").getByText("Aucune intervention", { exact: true });
  await expect(empty).toHaveCount(0);
  unavailable = false;
  await page.getByRole("button", { name: "Réessayer", exact: true }).press("Enter");
  await expect(empty).toBeVisible();
  await expect(page.getByLabel("Indicateurs des interventions")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test.beforeEach(async ({ context, workspaceRole }) => {
  const user = { id: "11111111-1111-4111-8111-111111111111", firstName: "Sophie", role: workspaceRole, email: `${workspaceRole}@example.test`, onboarding_complete: true };
  const token = await encode({ secret: "concierge-visual-fixture-secret", salt: "authjs.session-token", token: { ...user, sub: user.id }, maxAge: 3600 });
  await context.addCookies([{ name: "authjs.session-token", value: token, domain: "127.0.0.1", path: "/", httpOnly: true }]);
  await context.addInitScript(() => localStorage.setItem("theme", "mucha-dark"));
  await context.route("**/api/**", route => {
    const path = new URL(route.request().url()).pathname;
    let json: unknown = { items: [] };
    if (path === "/api/auth/session") json = { user, expires: "2099-01-01T00:00:00Z" };
    else if (path === "/api/profiles/current") json = user;
    else if (path === "/api/provider/interventions") json = { items: [], summary: { total: 0, in_progress: 0, pending: 0, completed: 0 } };
    else if (["/api/housing", "/api/quotes", "/api/profiles/owners", "/api/missions"].includes(path)) json = [];
    else if (path === "/api/service-requests") json = { items: new URL(route.request().url()).searchParams.get("limit") === "30" ? [{ id: "request-test", title: "Demande de test", recipient_status: "sent" }] : [] };
    else if (path === "/api/weather") return route.fulfill({ status: 503, json: { error: "Météo indisponible dans la fixture" } });
    return route.fulfill({ json });
  });
});

test("Conciergerie Nocturne : volet, rail, infobulles et tiroir", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto("/dashboard/concierge");
  // Passer par le vrai sélecteur : le thème initial peut être réinitialisé par l'hydratation.
  await page.getByRole("button", { name: "Changer de thème", exact: true }).click();
  await page.getByRole("button", { name: "Sélectionner thème Mucha Nocturne", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "mucha-dark");
  const sidebar = page.getByRole("complementary", { name: "Sidebar", exact: true, includeHidden: true });
  await openGroups(sidebar);
  await expect(sidebar.locator("nav a")).toHaveCount(17);
  await expect(sidebar).toHaveCSS("width", "260px");
  await expect(page.locator(".dashboard-main")).toHaveCSS("margin-left", "260px");
  await expect(sidebar.locator("nav a[aria-current='page']")).toHaveCount(1);
  await expect(sidebar.getByRole("link", { name: "Mes demandes", exact: false })).toHaveAccessibleName(/1 notification/);
  await expect(sidebar).toHaveCSS("background-image", /linear-gradient/);
  expect(await sidebar.evaluate(el => getComputedStyle(el).backgroundImage)).not.toContain("url(");
  console.log("Sidebar geometry", await sidebar.evaluate(el => ({
    top: el.getBoundingClientRect().top, bottom: el.getBoundingClientRect().bottom,
    height: el.getBoundingClientRect().height, viewport: innerHeight,
    document: document.documentElement.scrollHeight,
    position: getComputedStyle(el).position,
  })));
  const sidebarBox = (await sidebar.boundingBox())!;
  const sample = { x: Math.floor(sidebarBox.x + 200), y: Math.floor(sidebarBox.y + 10) };
  expect(await sidebar.evaluate((element, point) => element.contains(document.elementFromPoint(point.x, point.y)), sample)).toBe(true);
  const viewport = await page.screenshot({ path: "test-results/concierge-sidebar/open-viewport.png" });
  const headerPixel = await sharp(viewport).extract({ left: sample.x, top: sample.y, width: 1, height: 1 }).removeAlpha().raw().toBuffer();
  expect([...headerPixel]).toEqual([16, 29, 52]);
  const calendar = getLink(sidebar, "Planning");
  await expect(calendar).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  const frieze = sidebar.locator('svg[viewBox="0 0 24 800"]');
  const decorBox = (await frieze.boundingBox())!;
  expect(decorBox.x + decorBox.width).toBeLessThanOrEqual((await calendar.boundingBox())!.x);
  await expect(sidebar.locator('[class*="conciergeSidebarBottom"] p')).toHaveCount(0);
  await expect(sidebar.locator('[class*="conciergeFoot"]')).toHaveCount(0);
  const scrollBody = sidebar.locator('[class*="sidebarBody"]');
  const muse = sidebar.locator('img[src*="lunaire"]');
  await muse.scrollIntoViewIfNeeded();
  await expect(muse).toBeInViewport();
  await expect(muse).toHaveAttribute("alt", "");
  await expect.poll(() => muse.evaluate(el => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  const museBox = (await muse.boundingBox())!;
  expect(museBox.width).toBe(196);
  await expect(sidebar.locator('[class*="conciergeMoon"]')).toHaveCount(0);
  await expect(sidebar.locator('[class*="conciergeBotanical"]')).toHaveCount(1);
  expect(museBox.width / museBox.height).toBeCloseTo(1086 / 1448, 2);
  expect((await sidebar.locator("nav").boundingBox())!.y + (await sidebar.locator("nav").boundingBox())!.height).toBeLessThanOrEqual(museBox.y);
  await scrollBody.evaluate(el => { el.scrollTop = el.scrollHeight; });
  await expect(sidebar.getByRole("link", { name: "Paramètres", exact: true })).toBeInViewport();
  await scrollBody.evaluate(el => { el.scrollTop = 0; });
  await page.screenshot({ style: "nextjs-portal { visibility: hidden !important; }", path: "test-results/concierge-sidebar/open.png" });

  await sidebar.getByRole("button", { name: "Fermer la sidebar", exact: true }).click();
  await expect(sidebar).toHaveCSS("width", "72px");
  await expect(muse).toBeHidden();
  await expect(page.locator(".dashboard-main")).toHaveCSS("margin-left", "72px");
  const messages = getLink(sidebar, "Messagerie");
  await messages.hover();
  await expect(page.getByRole("tooltip")).toHaveText("Messagerie");
  await sidebar.getByRole("button", { name: "Déployer la sidebar" }).hover();
  await messages.focus();
  await expect(page.getByRole("tooltip")).toHaveText("Messagerie");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("tooltip")).toHaveCount(0);
  await page.screenshot({ style: "nextjs-portal { visibility: hidden !important; }", path: "test-results/concierge-sidebar/compact.png" });
  await sidebar.getByRole("button", { name: "Déployer la sidebar" }).click();
  await page.setViewportSize({ width: 1366, height: 760 });
  await muse.scrollIntoViewIfNeeded();
  await expect(muse).toBeInViewport();
  await page.setViewportSize({ width: 1366, height: 550 });
  const logoY = (await sidebar.getByAltText("PlanetLS").boundingBox())!.y;
  await scrollBody.evaluate(el => { el.scrollTop = el.scrollHeight; });
  expect((await sidebar.getByAltText("PlanetLS").boundingBox())!.y).toBe(logoY);
  await expect(sidebar.getByRole("link", { name: "Paramètres", exact: true })).toBeInViewport();
  await muse.scrollIntoViewIfNeeded();
  await expect(muse).toBeInViewport();
  await page.screenshot({ style: "nextjs-portal { visibility: hidden !important; }", path: "test-results/concierge-sidebar/low-height.png" });

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(sidebar).toHaveAttribute("inert", "");
  await expect(page.locator(".dashboard-main")).toHaveCSS("margin-left", "0px");
  const menuButton = getMenuButton(page);
  await menuButton.press("Enter");
  await expect(sidebar).not.toHaveAttribute("inert");
  await expect(sidebar).toHaveCSS("transform", "matrix(1, 0, 0, 1, 0, 0)");
  await expect(muse).toBeVisible();
  await expect(page.locator("body")).toHaveCSS("overflow", "hidden");
  const closeButton = sidebar.getByRole("button", { name: "Fermer la sidebar", exact: true });
  await expect(closeButton).toBeFocused();
  await scrollBody.evaluate(el => { el.scrollTop = 0; });
  await page.screenshot({ style: "nextjs-portal { visibility: hidden !important; }", path: "test-results/concierge-sidebar/mobile.png" });
  await page.keyboard.press("Escape");
  await expect(sidebar).toHaveAttribute("inert", "");
  await expect(menuButton).toBeFocused();
  await getLink(sidebar, "Planning").evaluate(element => element.focus());
  await expect(menuButton).toBeFocused();
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press("Tab");
    expect(await sidebar.evaluate(element => element.contains(document.activeElement))).toBe(false);
  }
  await expect(page.locator("body")).not.toHaveCSS("overflow", "hidden");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(errors).toEqual([]);
  const breakpoint = await page.locator(".dashboard-main").evaluate(element =>
    Number.parseFloat(getComputedStyle(element).getPropertyValue("--ds-breakpoint-dashboard-nav")));
  expect(Number.isFinite(breakpoint)).toBe(true);
  for (const [width, height] of [[1440, 900], [breakpoint + 1, 900], [breakpoint - 1, 900], [768, 900], [390, 844]]) {
    await page.setViewportSize({ width, height });
    if (width <= breakpoint) {
      await expect(page.locator(".dashboard-main")).toHaveCSS("margin-left", "0px");
      if (width === breakpoint - 1) {
        await expect(sidebar).toHaveAttribute("inert", "");
        await menuButton.press("Enter");
      }
    }
    await expect(sidebar).not.toHaveAttribute("inert");
    await expect(sidebar.locator("nav a")).toHaveCount(17);
    await scrollBody.evaluate(el => { el.scrollTop = 0; });
    const logoTop = (await sidebar.getByAltText("PlanetLS").boundingBox())!.y;
    await sidebar.locator("nav a").last().evaluate(el => (el as HTMLElement).blur());
    await sidebar.locator("nav a").last().focus();
    await expect(sidebar.locator("nav a").last()).toBeInViewport();
    await scrollBody.evaluate(el => { el.scrollTop = el.scrollHeight; });
    await expect(muse).toBeInViewport({ ratio: 1 });
    const imageBox = (await muse.boundingBox())!;
    const navBox = (await sidebar.locator("nav").boundingBox())!;
    expect(navBox.y + navBox.height).toBeLessThanOrEqual(imageBox.y);
    expect(imageBox.width).toBe(196);
    const botanicalBox = (await sidebar.locator('[class*="conciergeBotanical"]').boundingBox())!;
    expect(botanicalBox.x + botanicalBox.width).toBeLessThanOrEqual((await scrollBody.boundingBox())!.x + (await scrollBody.boundingBox())!.width);
    expect(imageBox.width / imageBox.height).toBeCloseTo(1086 / 1448, 2);
    expect((await sidebar.getByAltText("PlanetLS").boundingBox())!.y).toBe(logoTop);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ style: "nextjs-portal { visibility: hidden !important; }", path: "test-results/concierge-sidebar/scroll-" + width + "x" + height + ".png" });
    console.log("Muse accessible", { width, height, imageBox });
  }
  await page.setViewportSize({ width: 1366, height: 900 });
  for (const label of ["Mode clair", "Sepia 1900", "Art Deco"]) {
    await page.getByRole("button", { name: "Changer de thème", exact: true }).click();
    await page.getByRole("button", { name: `Sélectionner thème ${label}`, exact: true }).click();
    await expect(sidebar.locator("nav a")).toHaveCount(17);
    await expect(sidebar.locator('img[src*="lunaire"]')).toHaveCount(0);
    await page.screenshot({ style: "nextjs-portal { visibility: hidden !important; }", path: `test-results/concierge-sidebar/theme-${label.replaceAll(" ", "-")}.png` });
    await sidebar.getByRole("button", { name: "Fermer la sidebar", exact: true }).click();
    await expect(page.locator(".dashboard-main")).toHaveCSS("margin-left", "72px");
    await page.getByRole("button", { name: "Ouvrir ou fermer le menu" }).click();
  }
});

test("01C : arborescence, préférences et onglets du profil", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(conciergePath);
  const sidebar = getSidebar(page);
  const operations = getGroup(sidebar, "Opérations");
  const services = getGroup(sidebar, "Services et commercial");
  const account = getGroup(sidebar, "Compte et assistance");
  const management = getGroup(sidebar, "Gestion de l’activité");
  await expect(sidebar.locator("nav button[aria-controls] > span:first-child")).toHaveText(sections);
  expect(await sidebar.locator("nav a").evaluateAll(links => links.map(link => link.getAttribute("href")))).toEqual([
    "", "/planning", "/missions", "/maintenance", "/sejours", "/logements",
    "/contacts", "/messages", "/recherche", "/demandes", "/stocks", "/services-packages",
    "/profile?tab=documents", "/billing", "/finances/overview", "/settings", "/profile?tab=overview",
  ].map(path => conciergePath + path));
  await expect(sidebar.locator('a[href$="/billing"]')).toHaveCount(1);
  await expect(sidebar.locator('a[aria-current="page"]')).toHaveText("Tableau de bord");

  await operations.press("Enter");
  await expect(operations).toBeFocused();
  await expect(operations).toHaveCSS("outline-style", "solid");
  await expect(operations).toHaveAttribute("aria-expanded", "true");
  const controls = await operations.getAttribute("aria-controls");
  expect(controls).toBeTruthy();
  const controlledGroup = sidebar.locator(`[id="${controls}"]`);
  await expect(getLink(controlledGroup, "Planning")).toBeVisible();
  await services.press("Space");
  await expect(services).toHaveAttribute("aria-expanded", "true");
  await operations.press("Enter");
  await expect(controlledGroup).toBeHidden();
  await expect(services).toHaveAttribute("aria-expanded", "true");
  await page.reload();
  await expect(operations).toHaveAttribute("aria-expanded", "false");
  await expect(services).toHaveAttribute("aria-expanded", "true");

  const catalogue = getLink(sidebar, "Catalogue et packs de services");
  await catalogue.click();
  await expect(page).toHaveURL(/\/services-packages$/);
  await expect(catalogue).toHaveAttribute("aria-current", "page");
  await management.click();
  const financial = getLink(sidebar, "Suivi financier");
  await financial.click();
  await expect(page).toHaveURL(/\/finances\/overview$/);
  await expect(financial).toHaveAttribute("aria-current", "page");
  await expect(services).toHaveAttribute("aria-expanded", "true");

  await account.click();
  const profile = getLink(sidebar, "Mon compte");
  const documents = getLink(sidebar, "Documents");
  await profile.click();
  await expect(page).toHaveURL(/\/profile\?tab=overview$/);
  await expect(sidebar.locator('a[aria-current="page"]')).toHaveText("Mon compte");
  await documents.click();
  await expect(page).toHaveURL(/\/profile\?tab=documents$/);
  await expect(sidebar.locator('a[aria-current="page"]')).toHaveText("Documents");
  await page.goto(`${conciergePath}/profile`);
  await expect(sidebar.locator('a[aria-current="page"]')).toHaveText("Mon compte");
  await page.goto(`${conciergePath}/interventions/new`);
  await expect(operations).toHaveAttribute("aria-expanded", "true");
  await expect(sidebar.locator('a[aria-current="page"]')).toHaveText("Missions et interventions");

  await sidebar.getByRole("button", { name: "Fermer la sidebar", exact: true }).click();
  await page.reload();
  await expect(sidebar).toHaveAttribute("data-compact", "");
  await expect(sidebar).toHaveCSS("width", "72px");
  await expect(getLink(sidebar, "Planning")).toBeVisible();
  await sidebar.getByRole("button", { name: "Déployer la sidebar", exact: true }).click();
  await page.reload();
  await expect(operations).toBeVisible();
  await expect(services).toHaveAttribute("aria-expanded", "true");
});

test("02C : modes partagés, changement sans navigation et captures responsives", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(conciergePath);
  const sidebar = getSidebar(page);
  const dashboardUrl = page.url();
  const destinations = await sidebar.locator("nav a").evaluateAll(links => links.map(link => link.getAttribute("href")));
  const operations = getGroup(sidebar, "Opérations");
  await operations.click();
  await expect(operations).toHaveAttribute("aria-expanded", "true");
  await expect(sidebar.getByLabel("Mode d’affichage")).toHaveCount(0);

  for (const mode of ["simple", "standard", "expert"] as const) {
    await page.setViewportSize({ width: 1440, height: 900 });
    await getModeButton(page, mode).click();
    await expect(page.locator("body")).toHaveAttribute("data-concierge-dashboard-mode", mode);
    expect(page.url()).toBe(dashboardUrl);
    await expect(sidebar.locator('a[aria-current="page"]')).toHaveText("Tableau de bord");
    await expect(sidebar.locator("nav button[aria-controls] > span:first-child")).toHaveText(sections);
    expect(await sidebar.locator("nav a").evaluateAll(links => links.map(link => link.getAttribute("href")))).toEqual(destinations);
    await expect(operations).toHaveAttribute("aria-expanded", "true");
    if (mode === "simple") {
      await expect(page.getByRole("link", { name: "Ouvrir les alertes", exact: true }))
        .toHaveAttribute("href", "/dashboard/concierge/alertes");
    }

    await expect(getModeButton(page, mode)).toHaveAttribute("aria-pressed", "true");
    const otherMode = mode === "expert" ? "standard" : "expert";
    await getModeButton(page, otherMode).click();
    await expect(page.locator("body")).toHaveAttribute("data-concierge-dashboard-mode", otherMode);
    await expect(operations).toHaveAttribute("aria-expanded", "true");
    await getModeButton(page, mode).click();
    await expect(page.locator("body")).toHaveAttribute("data-concierge-dashboard-mode", mode);
    await expect(getModeButton(page, mode)).toHaveAttribute("aria-pressed", "true");
    expect(page.url()).toBe(dashboardUrl);

    if (mode === "simple") {
      const secondary = getGroup(sidebar, "Gestion de l’activité");
      await secondary.click();
      await expect(getLink(sidebar, "Documents")).toBeVisible();
      await getLink(sidebar, "Documents").click();
      await expect(page).toHaveURL(/\/profile\?tab=documents$/);
      await expect(sidebar.locator('a[aria-current="page"]')).toHaveText("Documents");
      await page.goto(conciergePath);
      await expect(getModeButton(page, "simple")).toHaveAttribute("aria-pressed", "true");
    }

    await page.screenshot({ path: testInfo.outputPath(`concierge-${mode}-1440-deployee.png`) });
    await sidebar.getByRole("button", { name: "Fermer la sidebar", exact: true }).click();
    await expect(sidebar).toHaveAttribute("data-compact", "");
    await expect(sidebar.locator('a[aria-current="page"]')).toHaveCount(1);
    await page.screenshot({ path: testInfo.outputPath(`concierge-${mode}-1440-compacte.png`) });
    await sidebar.getByRole("button", { name: "Déployer la sidebar", exact: true }).click();

    for (const width of [768, 390]) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 1024 });
      await expect(sidebar).toHaveAttribute("inert", "");
      await getMenuButton(page).click();
      await expect(sidebar).not.toHaveAttribute("inert");
      await expect(page.locator("body")).toHaveAttribute("data-concierge-dashboard-mode", mode);
      await expect(sidebar.locator("nav button[aria-controls] > span:first-child")).toHaveText(sections);
      await expect(sidebar.locator('a[aria-current="page"]')).toHaveCount(1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ path: testInfo.outputPath(`concierge-${mode}-${width}-tiroir-ouvert.png`) });
      await page.keyboard.press("Escape");
      await expect(sidebar).toHaveAttribute("inert", "");
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(sidebar).not.toHaveAttribute("inert");
  }
});

test("02C : préférences isolées entre comptes, onglets et reconnexion", async ({ page, context }) => {
  const accountA = { id: "11111111-1111-4111-8111-111111111111", firstName: "Sophie", role: "concierge", email: "a@example.test", onboarding_complete: true };
  const accountB = { id: "22222222-2222-4222-8222-222222222222", firstName: "Mina", role: "concierge", email: "b@example.test", onboarding_complete: true };
  let sessionUser: typeof accountA | typeof accountB | null = accountA;
  const configureSession = async (target: Page) => {
    await target.route("**/api/auth/session", route => route.fulfill({
      json: sessionUser ? { user: sessionUser, expires: "2099-01-01T00:00:00Z" } : null,
    }));
    await target.route("**/api/profiles/current", route => route.fulfill({ json: sessionUser ?? {} }));
  };
  await configureSession(page);
  await page.addInitScript(() => {
    localStorage.setItem("planetls-concierge-dashboard-preferences", '{"mode":"essential","contrast":"high"}');
    localStorage.setItem("planetls-concierge-sidebar-groups", '["Services et partenaires"]');
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(conciergePath);
  await expect(getModeButton(page, "standard")).toHaveAttribute("aria-pressed", "true");
  expect(await page.evaluate(() => localStorage.getItem("planetls-concierge-dashboard-preferences")))
    .toBe('{"mode":"essential","contrast":"high"}');

  await getModeButton(page, "expert").click();
  await expect(page.locator("body")).toHaveAttribute("data-concierge-dashboard-mode", "expert");
  const secondTab = await context.newPage();
  await configureSession(secondTab);
  await secondTab.setViewportSize({ width: 1440, height: 900 });
  await secondTab.goto(conciergePath);
  await expect(getModeButton(secondTab, "expert")).toHaveAttribute("aria-pressed", "true");
  await getModeButton(page, "simple").click();
  await expect(getModeButton(secondTab, "simple")).toHaveAttribute("aria-pressed", "true");
  await secondTab.close();
  await page.reload();
  await expect(getModeButton(page, "simple")).toHaveAttribute("aria-pressed", "true");

  sessionUser = accountB;
  await page.reload();
  await expect(getModeButton(page, "standard")).toHaveAttribute("aria-pressed", "true");
  await getModeButton(page, "standard").click();
  sessionUser = accountA;
  await page.reload();
  await expect(getModeButton(page, "simple")).toHaveAttribute("aria-pressed", "true");

  sessionUser = accountB;
  await page.reload();
  await expect(getModeButton(page, "standard")).toHaveAttribute("aria-pressed", "true");
  sessionUser = null;
  await page.goto("/login");
  expect(await page.evaluate(() => localStorage.getItem("planetls:concierge:11111111-1111-4111-8111-111111111111:dashboard")))
    .toContain('"mode":"simple"');
  sessionUser = accountA;
  await page.goto(conciergePath);
  await expect(getModeButton(page, "simple")).toHaveAttribute("aria-pressed", "true");
});

test("NAV-04 : groupes communs, migration compatible et isolation des comptes", async ({ page, context }) => {
  const accountA = { id: "11111111-1111-4111-8111-111111111111", firstName: "Sophie", role: "concierge", onboarding_complete: true };
  const accountB = { id: "22222222-2222-4222-8222-222222222222", firstName: "Mina", role: "concierge", onboarding_complete: true };
  let sessionUser = accountA;
  const configureSession = async (target: Page) => {
    await target.route("**/api/auth/session", route => route.fulfill({ json: { user: sessionUser, expires: "2099-01-01T00:00:00Z" } }));
    await target.route("**/api/profiles/current", route => route.fulfill({ json: sessionUser }));
  };
  await configureSession(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(conciergePath);
  await page.evaluate(() => {
    localStorage.setItem("planetls:concierge:11111111-1111-4111-8111-111111111111:groups", "{");
    localStorage.setItem("planetls:concierge:11111111-1111-4111-8111-111111111111:groups:standard", '["Opérations","Services et partenaires"]');
    localStorage.setItem("planetls:concierge:11111111-1111-4111-8111-111111111111:groups:expert", '["Stocks et ressources"]');
    localStorage.setItem("planetls:concierge:11111111-1111-4111-8111-111111111111:groups:simple", '["Toutes les autres fonctionnalités"]');
    localStorage.setItem("planetls-concierge-sidebar-groups", '["Réseau et collaborations"]');
  });
  await page.reload();
  const sidebar = getSidebar(page);
  await expect(getGroup(sidebar, "Opérations")).toHaveAttribute("aria-expanded", "true");
  await expect(getGroup(sidebar, "Services et commercial")).toHaveAttribute("aria-expanded", "true");
  await expect(getGroup(sidebar, "Stocks et ressources")).toHaveAttribute("aria-expanded", "false");
  await getGroup(sidebar, "Stocks et ressources").click();
  const commonKey = "planetls:concierge:11111111-1111-4111-8111-111111111111:groups";
  expect(JSON.parse((await page.evaluate(key => localStorage.getItem(key), commonKey))!)).toEqual([
    "Opérations", "Services et commercial", "Stocks et ressources",
  ]);
  expect(await page.evaluate(() => localStorage.getItem("planetls:concierge:11111111-1111-4111-8111-111111111111:groups:standard")))
    .toBe('["Opérations","Services et partenaires"]');

  const secondTab = await context.newPage();
  await configureSession(secondTab);
  await secondTab.goto(conciergePath);
  await getGroup(getSidebar(secondTab), "Stocks et ressources").click();
  await expect(getGroup(sidebar, "Stocks et ressources")).toHaveAttribute("aria-expanded", "false");
  await secondTab.close();
  await getModeButton(page, "expert").click();
  await expect(getGroup(sidebar, "Opérations")).toHaveAttribute("aria-expanded", "true");
  await expect(getGroup(sidebar, "Stocks et ressources")).toHaveAttribute("aria-expanded", "false");
  await page.reload();
  await expect(getGroup(sidebar, "Services et commercial")).toHaveAttribute("aria-expanded", "true");

  sessionUser = accountB;
  await page.reload();
  await expect(getGroup(sidebar, "Opérations")).toHaveAttribute("aria-expanded", "false");
  await expect(getGroup(sidebar, "Réseau et collaborations")).toHaveAttribute("aria-expanded", "false");
  await getGroup(sidebar, "Opérations").click();
  sessionUser = accountA;
  await page.reload();
  await expect(getGroup(sidebar, "Opérations")).toHaveAttribute("aria-expanded", "true");
  await expect(getGroup(sidebar, "Services et commercial")).toHaveAttribute("aria-expanded", "true");
  await page.evaluate(key => localStorage.setItem(key, "[]"), commonKey);
  await page.reload();
  await expect(getGroup(sidebar, "Opérations")).toHaveAttribute("aria-expanded", "false");
  await expect(getGroup(sidebar, "Services et commercial")).toHaveAttribute("aria-expanded", "false");
  expect(await page.evaluate(key => localStorage.getItem(key), commonKey)).toBe("[]");
  expect(await page.evaluate(() => localStorage.getItem("planetls-concierge-sidebar-groups")))
    .toBe('["Réseau et collaborations"]');
});

test("02D : favoris ordonnés, persistants et isolés par compte dans tous les modes", async ({ page, context }, testInfo) => {
  const accountA = { id: "11111111-1111-4111-8111-111111111111", firstName: "Sophie", role: "concierge", email: "a@example.test", onboarding_complete: true };
  const accountB = { id: "22222222-2222-4222-8222-222222222222", firstName: "Mina", role: "concierge", email: "b@example.test", onboarding_complete: true };
  let sessionUser: typeof accountA | typeof accountB | null = accountA;
  const configureSession = async (target: Page) => {
    await target.route("**/api/auth/session", route => route.fulfill({
      json: sessionUser ? { user: sessionUser, expires: "2099-01-01T00:00:00Z" } : null,
    }));
    await target.route("**/api/profiles/current", route => route.fulfill({ json: sessionUser ?? {} }));
  };
  await configureSession(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(conciergePath);
  await page.getByRole("button", { name: "Changer de thème", exact: true }).click();
  await page.getByRole("button", { name: "Sélectionner thème Mucha Nocturne", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "mucha-dark");

  const sidebar = getSidebar(page);
  const favorites = getFavorites(sidebar);
  const favoritesPreference = page.getByRole("checkbox", { name: /Afficher mes favoris dans la sidebar/ });
  await expect(favoritesPreference).not.toBeChecked();
  await expect(favorites).toHaveCount(0);
  await expect(sidebar.getByRole("button", { name: /(?:Ajouter|Retirer).*favoris/ })).toHaveCount(0);
  await favoritesPreference.check();
  await expect(favorites).toHaveCount(0);

  const operations = getGroup(sidebar, "Opérations");
  if (await operations.getAttribute("aria-expanded") === "false") await operations.click();
  await sidebar.getByRole("button", { name: "Ajouter Planning aux favoris" }).click();
  await sidebar.getByRole("button", { name: "Ajouter Missions et interventions aux favoris" }).click();
  await expect(favorites.locator("li")).toHaveCount(2);
  await expect(favorites.locator("a")).toHaveText(["Planning", "Missions et interventions"]);
  await expect(favorites.getByRole("button", { name: "Retirer Planning des favoris" })).toHaveAttribute("aria-pressed", "true");

  const moveMissionsUp = favorites.getByRole("button", { name: "Déplacer Missions et interventions vers le haut" });
  await moveMissionsUp.focus();
  await page.keyboard.press("Enter");
  await expect(favorites.locator("a")).toHaveText(["Missions et interventions", "Planning"]);
  await page.screenshot({ path: testInfo.outputPath("concierge-favoris-actives-desktop.png") });
  await favoritesPreference.uncheck();
  await expect(favorites).toHaveCount(0);
  await expect(sidebar.getByRole("button", { name: /(?:Ajouter|Retirer).*favoris/ })).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem("planetls:concierge:11111111-1111-4111-8111-111111111111:favorites")))
    .toBe('["/dashboard/concierge/missions","/dashboard/concierge/planning"]');
  await page.screenshot({ path: testInfo.outputPath("concierge-favoris-desactives-desktop.png") });
  await favoritesPreference.check();
  await expect(favorites.locator("a")).toHaveText(["Missions et interventions", "Planning"]);
  await expect(page).toHaveURL(conciergePath);
  await page.reload();
  await expect(favorites.locator("a")).toHaveText(["Missions et interventions", "Planning"]);

  for (const mode of ["simple", "standard", "expert"] as const) {
    await getModeButton(page, mode).click();
    await expect(favorites.locator("a")).toHaveText(["Missions et interventions", "Planning"]);
    await expect(page).toHaveURL(conciergePath);
  }

  const missionLink = favorites.getByRole("link", { name: "Missions et interventions", exact: true });
  await missionLink.click();
  await expect(page).toHaveURL(/\/dashboard\/concierge\/missions$/);
  await expect(missionLink).toHaveAttribute("aria-current", "page");
  await expect(sidebar.locator('nav a[aria-current="page"]')).toHaveCount(1);

  const secondTab = await context.newPage();
  await configureSession(secondTab);
  await secondTab.setViewportSize({ width: 1440, height: 900 });
  await secondTab.goto(conciergePath);
  const secondFavorites = getFavorites(getSidebar(secondTab));
  await expect(secondFavorites.locator("a")).toHaveText(["Missions et interventions", "Planning"]);
  await secondFavorites.getByRole("button", { name: "Déplacer Planning vers le haut" }).click();
  await expect(favorites.locator("a")).toHaveText(["Planning", "Missions et interventions"]);
  await secondTab.close();

  sessionUser = accountB;
  await page.goto(conciergePath);
  const favoritesPreferenceB = page.getByRole("checkbox", { name: /Afficher mes favoris dans la sidebar/ });
  await expect(favoritesPreferenceB).not.toBeChecked();
  await expect(getFavorites(sidebar)).toHaveCount(0);
  await favoritesPreferenceB.check();
  await expect(getFavorites(sidebar)).toHaveCount(0);
  sessionUser = accountA;
  await page.reload();
  await expect(page.getByRole("checkbox", { name: /Afficher mes favoris dans la sidebar/ })).toBeChecked();
  await expect(favorites.locator("a")).toHaveText(["Planning", "Missions et interventions"]);
  await favorites.getByRole("button", { name: "Retirer Planning des favoris" }).click();
  await expect(favorites.locator("a")).toHaveText(["Missions et interventions"]);
  await sidebar.getByRole("button", { name: "Ajouter Planning aux favoris" }).click();
  await expect(favorites.locator("a")).toHaveText(["Missions et interventions", "Planning"]);

  await page.getByRole("button", { name: "Changer de thème", exact: true }).click();
  await page.getByRole("button", { name: "Sélectionner thème Mucha Nocturne", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "mucha-dark");
  await page.screenshot({ path: testInfo.outputPath("concierge-favorites-final-desktop.png") });
  await sidebar.getByRole("button", { name: "Fermer la sidebar", exact: true }).click();
  await expect(sidebar).toHaveAttribute("data-compact", "");
  const compactFavoriteToggle = favorites.getByRole("button", { name: "Retirer Planning des favoris" });
  await compactFavoriteToggle.focus();
  await expect(compactFavoriteToggle).toBeVisible();
  await expect(favorites.getByRole("button", { name: "Restaurer les favoris par défaut" })).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("concierge-favorites-final-compact.png") });
  await sidebar.getByRole("button", { name: "Déployer la sidebar", exact: true }).click();
  await page.getByRole("button", { name: "Changer de thème", exact: true }).click();
  await page.getByRole("button", { name: "Sélectionner thème Mode clair", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.setViewportSize({ width: 390, height: 844 });
  if (await sidebar.getAttribute("inert") !== null) await getMenuButton(page).click();
  await expect(favorites).toBeVisible();
  await expect(favorites.getByRole("button", { name: "Retirer Planning des favoris" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("concierge-favorites-final-mobile.png") });
  await page.keyboard.press("Escape");
  sessionUser = null;
  await page.goto("/login");
  sessionUser = accountA;
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(conciergePath);
  const reconnectedSidebar = getSidebar(page);
  if (await reconnectedSidebar.getAttribute("data-compact") !== null) {
    await reconnectedSidebar.getByRole("button", { name: "Déployer la sidebar" }).click();
  }
  const reconnectedFavorites = getFavorites(reconnectedSidebar);
  await expect(reconnectedFavorites.locator("a")).toHaveText(["Missions et interventions", "Planning"]);
  await page.once("dialog", dialog => dialog.accept());
  await reconnectedFavorites.getByRole("button", { name: "Restaurer les favoris par défaut" }).click();
  await expect(reconnectedFavorites).toHaveCount(0);
  await expect(reconnectedFavorites.locator("li")).toHaveCount(0);
});

test("01C : tiroir et raccourcis mobiles en thème clair", async ({ page }, testInfo) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(conciergePath);
  const sidebar = getSidebar(page);
  const menu = getMenuButton(page);
  await page.getByRole("button", { name: "Changer de thème", exact: true }).click();
  await page.getByRole("button", { name: "Sélectionner thème Mode clair", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  for (const width of [390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    if (width < 1440) {
      await expect(sidebar).toHaveAttribute("inert", "");
      await menu.press("Enter");
      await expect(sidebar.getByRole("button", { name: "Fermer la sidebar", exact: true })).toBeFocused();
    }
    await expect(sidebar).not.toHaveAttribute("inert");
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath(`clair-${width}.png`) });
    if (width < 1440) {
      await page.keyboard.press("Escape");
      await expect(menu).toBeFocused();
      await expect(sidebar).toHaveAttribute("inert", "");
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });
  const dock = page.getByRole("navigation", { name: "Navigation mobile terrain", exact: true });
  for (const [label, path] of [["Planning", "/planning"], ["Missions", "/missions"], ["Messages", "/messages"], ["Accueil", ""]]) {
    const shortcut = dock.getByRole("button", { name: label, exact: true });
    const box = (await shortcut.boundingBox())!;
    await shortcut.click({ position: { x: box.width / 2, y: 8 } });
    await expect(page).toHaveURL(conciergePath + path);
    await expect(shortcut).toHaveAttribute("aria-current", "page");
    await expect(sidebar).toHaveAttribute("inert", "");
  }
  expect(errors).toEqual([]);
});

test("01C : compteur des demandes, cadence et requête lente", async ({ page }) => {
  const now = new Date();
  await page.clock.install({ time: now });
  await page.clock.pauseAt(new Date(now.getTime() + 1000));
  const sidebarPoll = (url: URL) => url.pathname === "/api/service-requests"
    && url.searchParams.get("view") === "concierge" && url.searchParams.get("limit") === "30";
  let requests = 0;
  let releaseFirst!: () => void;
  const firstHeld = new Promise<void>(resolve => { releaseFirst = resolve; });
  await page.route(sidebarPoll, async route => {
    requests++;
    if (requests === 1) await firstHeld;
    await route.fulfill({ json: { items: [{ id: "request-test", recipient_status: "sent" }] } });
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  try {
    await page.goto(conciergePath);
    const sidebar = getSidebar(page);
    const network = getGroup(sidebar, "Réseau et collaborations");
    await expect(network).toBeVisible();
    await expect(network).toHaveAttribute("aria-expanded", "false");
    await expect.poll(async () => {
      await page.clock.runFor(1);
      return requests;
    }).toBe(1);
    await page.clock.runFor(60_000);
    expect(requests).toBe(1);
    releaseFirst();
    await expect(network).toHaveAccessibleName(/1 demandes/);

    const apiRequests: string[] = [];
    page.on("request", request => {
      if (new URL(request.url()).pathname.startsWith("/api/")) apiRequests.push(request.url());
    });
    await network.press("Enter");
    await expect(sidebar.getByRole("link", { name: /^Mes demandes/ })).toHaveAccessibleName(/1 notification/);
    await network.press("Enter");
    await expect(network).toHaveAttribute("aria-expanded", "false");
    await expect(network).toHaveAccessibleName(/1 demandes/);
    expect(apiRequests).toEqual([]);
    await page.clock.runFor(29_000);
    expect(requests).toBe(1);
    await page.clock.runFor(1000);
    await expect.poll(() => requests).toBe(2);
  } finally {
    releaseFirst();
  }
});

test("P2-03 : accès direct à la tournée et retour au planning ordinaire", async ({ page }, testInfo) => {
  const start = new Date();
  start.setHours(12, 0, 0, 0);
  const end = new Date(start.getTime() + 60 * 60 * 1000);
  await page.route("**/api/missions?**", route => route.fulfill({ json: [{
    id: "mission-test",
    title: "Intervention de recette",
    status: "scheduled",
    scheduled_start: start.toISOString(),
    scheduled_end: end.toISOString(),
  }] }));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/dashboard/concierge");
  const itinerary = page.getByRole("link", { name: "Voir l'itinéraire" });
  await expect(itinerary).toBeVisible();
  await itinerary.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/planning\?vue=tournee$/);
  const tour = page.locator("details#tournee");
  const summary = tour.locator("summary");
  await expect(tour).toHaveAttribute("open", "");
  await expect(summary).toBeFocused();
  await expect(summary).toBeInViewport();
  await page.screenshot({ path: testInfo.outputPath("tournee-ouverte.png") });
  await page.keyboard.press("Enter");
  await expect(tour).not.toHaveAttribute("open", "");
  await page.reload();
  await expect(tour).toHaveAttribute("open", "");
  await page.goBack();
  await expect(itinerary).toBeVisible();
  await page.goForward();
  await expect(tour).toHaveAttribute("open", "");
  await getLink(getSidebar(page), "Planning").click();
  await expect(page).toHaveURL(/\/planning$/);
  await expect(tour).not.toHaveAttribute("open", "");
});

test("P2-03 B : création depuis le planning", async ({ page }, testInfo) => {
  await page.goto("/dashboard/concierge/planning");
  const create = page.getByRole("link", { name: "Ajouter une intervention", exact: true });
  for (const width of [390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await create.focus();
    await expect(create).toBeFocused();
    await expect(create).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath(`planning-${width}.png`) });
  }
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/interventions\/new$/);
  await expect(page.getByText("Aucun logement disponible")).toBeVisible();
});

test("P2-03 C : navigation Interventions et Maintenance", async ({ page }) => {
  const timestamp = new Date().toISOString();
  await page.route("**/api/missions/mission-test", route => route.fulfill({ json: {
    mission: {
      id: "mission-test",
      title: "Intervention de recette",
      description: null,
      status: "pending",
      priority: "normal",
      amount: null,
      currency: null,
      scheduled_start: null,
      scheduled_end: null,
      created_at: timestamp,
      updated_at: timestamp,
    },
    participants: {},
    events: [],
    conversations: [],
    quotes: [],
    invoices: [],
    provider_interventions: [],
    providers: [],
    evidence: { proof_links: [], checklist: [] },
  } }));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/dashboard/concierge/interventions/new");

  const sidebar = page.getByRole("complementary", { name: "Sidebar", exact: true, includeHidden: true });
  const interventions = getLink(sidebar, "Missions et interventions");
  const maintenance = sidebar.getByRole("link", { name: "Maintenance", exact: true });
  await expect(interventions).toHaveAttribute("aria-current", "page");
  await expect(interventions).toHaveAttribute("href", "/dashboard/concierge/missions");
  await page.goto("/dashboard/concierge/missions");
  await expect(page).toHaveURL(/\/missions$/);
  await expect(interventions).toHaveAttribute("aria-current", "page");
  await page.goto("/dashboard/concierge/missions/mission-test");
  await expect(page.getByRole("heading", { name: "Intervention de recette", exact: true })).toBeVisible();
  await expect(interventions).toHaveAttribute("aria-current", "page");
  await expect(maintenance).toHaveAttribute("href", "/dashboard/concierge/maintenance");
  await page.goto("/dashboard/concierge/maintenance");
  await expect(page).toHaveURL(/\/maintenance$/);
  await expect(maintenance).toHaveAttribute("aria-current", "page");
  await expect(sidebar.locator('[aria-current="page"]')).toHaveCount(1);

  await page.getByRole("button", { name: "Changer de thème", exact: true }).click();
  await page.getByRole("button", { name: "Sélectionner thème Mucha Nocturne", exact: true }).click();
  await sidebar.getByRole("button", { name: "Fermer la sidebar", exact: true }).click();
  await interventions.focus();
  await expect(page.getByRole("tooltip")).toHaveText("Missions et interventions");
  await page.keyboard.press("Enter");
  await expect(interventions).toHaveAttribute("aria-current", "page");

  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Ouvrir ou fermer le menu" }).click();
  await expect(interventions).toHaveAttribute("aria-current", "page");
  await maintenance.click();
  await expect(page).toHaveURL(/\/maintenance$/);
  await expect(sidebar).toHaveAttribute("inert", "");
});

test.describe("Régression sidebar artisan", () => {
  test.use({ workspaceRole: "provider" });

  test("ouvre le groupe actif et conserve les groupes ouverts manuellement", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/dashboard/provider/planning", { waitUntil: "commit" });
    const sidebar = page.getByRole("complementary", { name: "Sidebar", includeHidden: true });
    const interventions = sidebar.getByRole("button", { name: "Interventions", exact: true });
    const clients = sidebar.getByRole("button", { name: "Clients", exact: true });
    const planning = sidebar.getByRole("link", { name: "Planning", exact: true });
    await expect(interventions).toHaveAttribute("aria-expanded", "true");
    await expect(planning).toHaveClass(/active/);
    await interventions.focus();
    await page.keyboard.press("Enter");
    await expect(interventions).toHaveAttribute("aria-expanded", "false");
    await clients.focus();
    await page.keyboard.press("Enter");
    await expect(clients).toHaveAttribute("aria-expanded", "true");
    await page.reload({ waitUntil: "commit" });
    await expect(clients).toHaveAttribute("aria-expanded", "true");
    await expect(interventions).toHaveAttribute("aria-expanded", "true");
    await expect(planning).toHaveAttribute("href", "/dashboard/provider/planning");
    await page.keyboard.press("Escape");
    await expect(page.locator(".dashboard-main")).toHaveCSS("margin-left", "0px");

    await page.setViewportSize({ width: 390, height: 844 });
    await expect(sidebar).toHaveAttribute("inert", "");
    await page.getByRole("button", { name: "Ouvrir ou fermer le menu" }).click();
    await expect(sidebar).not.toHaveAttribute("inert");
    await planning.focus();
    await expect(planning).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(sidebar).toHaveAttribute("inert", "");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
});

test.describe("P2-05 artisan", () => {
  test.use({ workspaceRole: "provider" });

  test("le planning ouvre la bonne intervention et reste lisible sur le terrain", async ({ page }, testInfo) => {
    const start = new Date();
    start.setDate(start.getDate() + 1);
    start.setHours(10, 0, 0, 0);
    const end = new Date(start.getTime() + 3600000);
    const item = {
      id: "porte-reperage",
      title: "Réglage de la porte",
      status: "accepted",
      priority: "high",
      location_label: "Résidence des Pins",
      scheduled_start: start.toISOString(),
      scheduled_end: end.toISOString(),
      created_at: start.toISOString(),
      budget_amount: null,
    };
    await page.route("**/api/provider/interventions", route => route.fulfill({ json: {
      items: [item, { ...item, id: "autre", title: "Autre intervention", scheduled_start: null, scheduled_end: null }],
      summary: { total: 2, in_progress: 0, pending: 0, completed: 0 },
    } }));
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/dashboard/provider/planning", { waitUntil: "domcontentloaded" });
    const upcoming = page.getByRole("link", { name: "Réglage de la porte", exact: true });
    await expect(upcoming).toHaveAttribute("href", "/dashboard/provider/interventions?intervention=porte-reperage#liste-interventions");
    await upcoming.press("Enter");
    await expect(page).toHaveURL(/\/interventions\?intervention=porte-reperage#liste-interventions$/);
    const list = page.locator("#liste-interventions");
    await expect(list.getByRole("heading", { name: "Réglage de la porte" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Ajouter une intervention" })).toHaveCount(0);
    await expect(list.getByRole("heading", { name: "Autre intervention" })).toHaveCount(0);
    await expect(list.getByText("Acceptée", { exact: true }).first()).toBeVisible();
    await expect(list.getByText("Résidence des Pins", { exact: true })).toBeVisible();
    await expect(list.getByText(/^Fin ·/)).toBeVisible();
    await expect(page.getByRole("complementary", { name: "Sidebar" }).getByRole("link", { name: "Toutes les interventions" })).toHaveClass(/active/);
    for (const width of [1440, 768, 390]) {
      await page.setViewportSize({ width, height: 900 });
      const edit = list.getByRole("button", { name: "Modifier", exact: true });
      await edit.scrollIntoViewIfNeeded();
      await edit.focus();
      await expect(edit).toBeFocused();
      await expect(edit).toBeInViewport();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ path: testInfo.outputPath(`intervention-${width}.png`), animations: "disabled" });
    }
    await list.getByRole("button", { name: "Modifier", exact: true }).press("Enter");
    await expect(page.getByRole("heading", { name: "Modifier une intervention" })).toBeFocused();
    await page.getByRole("button", { name: "Annuler", exact: true }).press("Enter");
    await expect(list.getByRole("heading", { name: "Intervention sélectionnée" })).toBeFocused();
    await list.getByRole("link", { name: "Toutes les interventions" }).press("Enter");
    await expect(list.getByRole("heading", { name: "Autre intervention" })).toBeVisible();
  });

  test("les lectures en échec ne se présentent pas comme une liste vide", async ({ page }) => {
    await page.route("**/api/provider/workspace", route => route.fulfill({ json: {
      profile: { first_name: "Sophie" },
      summary: { is_pro: false },
    } }));
    let unavailable = true;
    await page.route("**/api/provider/interventions", route => unavailable
      ? route.fulfill({ status: 503, json: { error: "Interventions indisponibles" } })
      : route.fulfill({ json: { items: [], summary: { total: 0, in_progress: 0, pending: 0, completed: 0 } } }));
    await page.goto("/dashboard/provider", { waitUntil: "domcontentloaded" });
    await expect(page.getByText("Indicateurs temporairement indisponibles")).toBeVisible();
    await expect(page.getByText("Interventions à venir", { exact: true })).toHaveCount(0);
    await page.goto("/dashboard/provider/interventions", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("alert").filter({ hasText: "Interventions indisponibles" })).toBeVisible();
    await expect(page.getByText("Aucune intervention pour le moment.")).toHaveCount(0);
    unavailable = false;
    await page.getByRole("button", { name: "Réessayer", exact: true }).click();
    await expect(page.getByText("Aucune intervention pour le moment.")).toBeVisible();
    await expect(page.getByText("0 intervention", { exact: true }).first()).toBeVisible();
  });
});
