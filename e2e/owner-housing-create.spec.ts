import { expect, test } from "@playwright/test";
import { encode } from "next-auth/jwt";

const createPath = "/dashboard/owner/logements/create";
const listPath = "/dashboard/owner/logements";
const user = { id: "4dae1e64-5d5e-4ab7-ad7f-7eed4b3e46c9", role: "owner", firstName: "Nathalie", email: "owner@example.test" };

test("création propriétaire sur fixtures : sélections multiples, clavier et édition", async ({ page, context }) => {
  test.setTimeout(240_000);
  const token = await encode({ secret: "traveler-stays-fixture-secret", salt: "authjs.session-token", token: { ...user, sub: user.id }, maxAge: 3600 });
  await context.addCookies([{ name: "authjs.session-token", value: token, domain: "127.0.0.1", path: "/", httpOnly: true }]);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const housingPosts: Array<Record<string, unknown>> = [];
  const housingPatches: Array<Record<string, unknown>> = [];
  let savedHousing: Record<string, unknown> = {};
  await context.route("**/api/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path === "/api/auth/session") return route.fulfill({ json: { user, expires: "2099-01-01T00:00:00Z" } });
    if (path === "/api/profiles/current" || path === "/api/profiles/me") return route.fulfill({ json: user });
    if (path === "/api/weather") return route.fulfill({ status: 503, json: { error: "Météo indisponible" } });
    if (path === "/api/housing" && request.method() === "POST") {
      housingPosts.push(request.postDataJSON());
      savedHousing = { ...housingPosts[0], id: 1 };
      return route.fulfill({ status: 201, json: { id: 1 } });
    }
    if (path === "/api/housing/1") {
      if (request.method() === "PATCH") {
        housingPatches.push(request.postDataJSON());
        savedHousing = { ...savedHousing, ...housingPatches.at(-1) };
      }
      return route.fulfill({ json: savedHousing });
    }
    return route.fulfill({ json: path === "/api/housing" ? [] : {} });
  });

  // Charge le registre avant les assertions de navigation sous Next en développement.
  await page.goto(listPath);
  await expect(page.getByRole("heading", { name: "Mes logements", exact: true })).toBeVisible();
  await page.goto(createPath);
  const title = page.getByRole("heading", { name: "Ajouter un logement", exact: true });
  const create = page.getByRole("button", { name: "Créer le logement" });
  const name = page.getByLabel("Nom du logement *");
  await expect(title).toBeVisible();
  await name.fill("Villa des Pins");
  await page.getByLabel("Adresse *").fill("123 route des Pins");
  await page.getByLabel("Ville *").fill("Sainte-Maxime");
  await page.getByLabel("Surface (m²)", { exact: true }).fill("100");
  await page.getByLabel("Chambres", { exact: true }).fill("0");

  const platforms = page.getByRole("group", { name: "Plateformes de diffusion" });
  const airbnb = platforms.getByRole("checkbox", { name: "Airbnb" });
  await airbnb.focus();
  await page.keyboard.press("Space");
  await expect(airbnb).toBeChecked();
  expect(await airbnb.evaluate((input) => getComputedStyle(input).outlineStyle)).not.toBe("none");
  await platforms.getByRole("checkbox", { name: "Booking.com" }).check();
  await platforms.getByLabel("Autre plateforme").fill("Office local, réseau côtier");
  await platforms.getByLabel("Autre plateforme").press("Enter");
  await expect(platforms.getByRole("checkbox", { name: "Office local, réseau côtier" })).toBeChecked();
  const primary = page.getByLabel("Plateforme principale (facultative)");
  await primary.selectOption("Airbnb");
  await airbnb.uncheck();
  await expect(primary).toHaveValue("");
  await expect(primary.locator("option", { hasText: "Airbnb" })).toHaveCount(0);
  const equipment = page.getByRole("group", { name: "Équipements principaux" });
  await equipment.getByRole("checkbox", { name: "Wi-Fi" }).check();
  await equipment.getByRole("checkbox", { name: "Piscine" }).check();
  await equipment.getByLabel("Autre équipement").fill("Coffre à jouets");
  await equipment.getByRole("button", { name: "Ajouter", exact: true }).click();

  await create.click();
  await expect(page).toHaveURL(new RegExp(`${listPath}$`));
  expect(housingPosts).toHaveLength(1);
  expect(housingPosts[0]).toMatchObject({
    statut: "pret",
    plateforme: null,
    infos: { platforms: ["Booking", "Office local, réseau côtier"], amenities: ["Wi-Fi", "Piscine", "Coffre à jouets"] },
  });

  savedHousing.infos = { ...(savedHousing.infos as Record<string, unknown>), plateformes: ["Canal historique"] };
  await page.goto(`${listPath}/1?tab=infos#informations`);
  const detailPlatforms = page.getByRole("group", { name: "Plateformes de diffusion" });
  await expect(detailPlatforms.getByRole("checkbox", { name: "Booking.com" })).toBeChecked();
  await expect(detailPlatforms.getByRole("checkbox", { name: "Canal historique" })).toBeChecked();
  await page.getByRole("button", { name: "Modifier cet onglet" }).click();
  await detailPlatforms.getByRole("checkbox", { name: "Expedia" }).check();
  await page.getByLabel("Plateforme principale (facultative)").selectOption("Expedia");
  await page.getByRole("checkbox", { name: "Coffre à jouets", exact: true }).press("Space");
  await page.getByRole("button", { name: "Enregistrer les modifications", exact: true }).last().click();
  await expect(detailPlatforms.getByRole("checkbox", { name: "Expedia" })).toBeDisabled();
  expect(housingPatches[0]).toMatchObject({
    plateforme: "Expedia",
    infos: { platforms: ["Booking", "Office local, réseau côtier", "Canal historique", "Expedia"], amenities: ["Wi-Fi", "Piscine"] },
  });
  expect(errors).toEqual([]);
});
