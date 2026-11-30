import { expect, test } from "@playwright/test";

test("les quatre espaces remplacent les deux champs après chaque clic explicite", async ({ page }) => {
  const roles = ["owner", "concierge", "provider", "admin"];
  let selections = 0;
  await page.route("**/api/auth/dev-workspace-login", async (route) => {
    if (route.request().method() === "GET") {
      await route.fulfill({ json: { workspaces: roles.map((key) => ({ key, label: key, href: `/dashboard/${key}` })) } });
      return;
    }
    selections++;
    const { workspace } = route.request().postDataJSON();
    await route.fulfill({ json: { workspace, email: `${workspace}@example.test`, password: `fixture-${workspace}` } });
  });
  await page.goto("/login?workspace=owner");
  await expect(page.getByRole("button", { name: /^Administration/ })).toBeVisible();
  await expect(page.locator("#email")).toHaveValue("");
  await expect(page.locator("#password")).toHaveValue("");
  expect(selections).toBe(0);
  for (const [role, label] of [["owner", "Propriétaire"], ["concierge", "Conciergerie"], ["provider", "Artisan"], ["admin", "Administration"], ["owner", "Propriétaire"]]) {
    await page.getByRole("button", { name: new RegExp(`^${label}`) }).click();
    await expect(page.locator("#email")).toHaveValue(`${role}@example.test`);
    await expect.poll(async () => await page.locator("#password").inputValue() === `fixture-${role}`).toBe(true);
    await expect(page.locator("#password")).toHaveAttribute("type", "password");
  }
  expect(selections).toBe(5);
});
