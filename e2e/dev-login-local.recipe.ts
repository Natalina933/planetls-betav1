import { expect, test } from "@playwright/test";

test("quatre espaces : sélection masquée, session normale, redirection, déconnexion et changement de compte", async ({ page }) => {
  for (const [role, label, email] of [
    ["owner", "Propriétaire", "owner@planetls.test"],
    ["concierge", "Concierge", "concierge@planetls.test"],
    ["provider", "Artisan", "artisan@planetls.test"],
    ["admin", "Administration", "admin@planetls.test"],
  ]) {
    await page.goto("/login");
    await page.getByRole("button", { name: new RegExp(`^${label}`) }).click();
    await expect(page.locator("#email")).toHaveValue(email);
    // Boolean assertions ensure test failures never print a password.
    await expect.poll(async () => (await page.locator("#password").inputValue()).length > 0).toBe(true);
    await expect(page.locator("#password")).toHaveAttribute("type", "password");
    if (role === "owner") {
      for (const [name, width, height] of [["desktop", 1440, 1000], ["mobile", 390, 844]] as const) {
        await page.setViewportSize({ width, height });
        await page.screenshot({ path: `test-results/dev-login-02/${name}.png`, fullPage: true });
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      }
      await page.setViewportSize({ width: 1440, height: 1000 });
    }
    await page.getByRole("button", { name: "Se connecter", exact: true }).click();
    await page.waitForURL(`**/dashboard/${role}`, { waitUntil: "domcontentloaded", timeout: 120_000 });
    const session = await (await page.request.get("/api/auth/session")).json();
    expect(session.user.role).toBe(role);
    expect(session.user.email).toBe(email);
    const other = role === "owner" ? "provider" : "owner";
    const foreign = await page.request.get(`/dashboard/${other}`, { maxRedirects: 0 });
    expect(foreign.status()).toBe(307);
    expect(new URL(foreign.headers().location, page.url()).pathname).toBe(`/dashboard/${role}`);
    if (role !== "provider" && role !== "admin") {
      expect((await page.request.get("/api/provider/interventions")).status()).toBe(403);
    }
    // Normal NextAuth confirmation, independent of dashboard data loading.
    await page.goto("/api/auth/signout");
    await page.getByRole("button", { name: /sign out/i }).click();
    await expect.poll(async () => (await (await page.request.get("/api/auth/session")).json())?.user ?? null).toBe(null);
    console.log(`${role} : connexion, session, redirection et déconnexion validées`);
  }
});
