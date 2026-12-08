import { expect, test } from "@playwright/test";
import { encode } from "next-auth/jwt";

const createPath = "/dashboard/owner/logements/create";
const listPath = "/dashboard/owner/logements";
const user = { id: "4dae1e64-5d5e-4ab7-ad7f-7eed4b3e46c9", role: "owner", firstName: "Nathalie", email: "owner@example.test" };
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jf2sAAAAASUVORK5CYII=", "base64");

test("création propriétaire sur fixtures : saisie, galerie, clavier et trois formats", async ({ page, context }) => {
  test.setTimeout(240_000);
  const token = await encode({ secret: "traveler-stays-fixture-secret", salt: "authjs.session-token", token: { ...user, sub: user.id }, maxAge: 3600 });
  await context.addCookies([{ name: "authjs.session-token", value: token, domain: "127.0.0.1", path: "/", httpOnly: true }]);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  let photoPosts = 0;
  let photoDeletes = 0;
  const housingPosts: Array<Record<string, unknown>> = [];
  const housingPatches: Array<Record<string, unknown>> = [];
  let savedHousing: Record<string, unknown> = {};
  await context.route("**/api/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path === "/api/auth/session") return route.fulfill({ json: { user, expires: "2099-01-01T00:00:00Z" } });
    if (path === "/api/profiles/current" || path === "/api/profiles/me") return route.fulfill({ json: user });
    if (path === "/api/weather") return route.fulfill({ status: 503, json: { error: "Météo indisponible" } });
    if (path === "/api/housing/photos") {
      if (request.method() === "POST") {
        photoPosts++;
        expect(request.postData()).toContain("draft");
        if (photoPosts === 2) return route.fulfill({ status: 500, json: { error: "Envoi interrompu" } });
        return route.fulfill({ json: { path: `${user.id}/draft/photo-${photoPosts}.png` } });
      }
      if (request.method() === "DELETE") {
        photoDeletes++;
        return route.fulfill({ json: { ok: true } });
      }
      return route.fulfill({ body: png, contentType: "image/png" });
    }
    if (path === "/api/housing" && request.method() === "POST") {
      housingPosts.push(request.postDataJSON());
      if (housingPosts.length === 1) return route.fulfill({ status: 500, json: { error: "Enregistrement temporairement indisponible." } });
      savedHousing = { ...housingPosts[1], id: 1 };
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
  const cancel = page.getByRole("link", { name: "Annuler", exact: true });
  const back = page.getByRole("link", { name: "Retour aux logements" });
  const name = page.getByLabel("Nom du logement *");
  const gallery = page.getByRole("region", { name: "Photos du logement" });
  const file = gallery.getByLabel("Ajouter des photos");
  await expect(title).toBeVisible();
  await expect(back).toHaveAttribute("href", listPath);
  await expect(cancel).toHaveAttribute("href", listPath);
  await expect(page.getByText("0 sur 3 renseignées")).toBeVisible();
  await expect(page.getByLabel("Statut initial")).toHaveValue("pret");
  await expect(page.getByText("Services", { exact: true })).toHaveCount(0);
  await expect(gallery.getByText("JPG, PNG ou WebP. 8 Mo maximum par photo.")).toBeVisible();
  for (const width of [1440, 768, 390]) {
    await page.setViewportSize({ width, height: width === 390 ? 650 : 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    await page.screenshot({ path: `test-results/owner-housing-create-${width}.png`, fullPage: true, animations: "disabled" });
  }

  await file.focus();
  await expect(file).toBeFocused();
  expect(await file.evaluate((input) => getComputedStyle(input.parentElement!).outlineStyle)).not.toBe("none");
  await page.keyboard.press("Tab");
  await expect(cancel).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(create).toBeFocused();
  expect(await create.evaluate((button) => {
    const { x, y, width, height } = button.getBoundingClientRect();
    return button.contains(document.elementFromPoint(x + width / 2, y + height / 2));
  })).toBe(true);
  await page.keyboard.press("Enter");
  await expect(name).toBeFocused();
  expect(housingPosts).toHaveLength(0);

  await cancel.click();
  await expect(page).toHaveURL(new RegExp(`${listPath}$`));
  await page.goto(createPath);
  await name.fill("Villa des Pins");
  await page.getByLabel("Adresse *").fill("123 route des Pins");
  await page.getByLabel("Ville *").fill("Sainte-Maxime");
  await expect(page.getByText("3 sur 3 renseignées")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Villa des Pins" })).toBeVisible();
  await create.click();
  await expect(page.getByLabel("Surface (m²) *")).toBeFocused();
  await page.getByLabel("Surface (m²) *").fill("100");
  await page.getByLabel("Chambres *").fill("0");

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

  await file.setInputFiles({ name: "document.pdf", mimeType: "application/pdf", buffer: Buffer.from("fixture") });
  await expect(gallery.getByRole("alert")).toContainText("document.pdf");
  await file.setInputFiles({ name: "trop-lourde.png", mimeType: "image/png", buffer: Buffer.alloc(8 * 1024 * 1024 + 1) });
  await expect(gallery.getByRole("alert")).toContainText("trop-lourde.png");
  expect(photoPosts).toBe(0);
  await file.setInputFiles([
    { name: "salon.png", mimeType: "image/png", buffer: png },
    { name: "jardin.png", mimeType: "image/png", buffer: png },
  ]);
  await expect(gallery.getByRole("alert")).toContainText("jardin.png");
  await expect(gallery.getByRole("img", { name: "Photo 1 du logement" })).toBeVisible();
  await file.setInputFiles({ name: "jardin.png", mimeType: "image/png", buffer: png });
  await expect(gallery.getByRole("alert")).toHaveCount(0);
  await gallery.getByRole("button", { name: "Définir la photo 2 comme principale" }).click();
  await expect(gallery.getByRole("button", { name: "Photo 1 principale" })).toBeDisabled();
  await gallery.getByRole("button", { name: "Retirer la photo 2" }).click();
  await expect(gallery.getByRole("img", { name: "Photo 2 du logement" })).toHaveCount(0);
  expect(photoDeletes).toBe(1);

  await create.click();
  await expect(page.getByRole("alert").filter({ hasText: "Enregistrement temporairement indisponible." })).toBeVisible();
  await expect(name).toHaveValue("Villa des Pins");
  await create.click();
  await expect(page).toHaveURL(new RegExp(`${listPath}$`));
  expect(housingPosts).toHaveLength(2);
  expect(housingPosts[1]).toMatchObject({
    statut: "pret",
    plateforme: null,
    photo_principale: `${user.id}/draft/photo-3.png`,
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
