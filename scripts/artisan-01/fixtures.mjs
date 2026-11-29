// Explicitly authorized fixtures only, through the ordinary authenticated API.
import fs from "node:fs";
import { chromium } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { readEnvFile, validateSupabase } from "../dev-environment.mjs";

if (!process.argv.includes("--create-authorized-fixtures")) throw Error("Explicit authorized fixture creation flag required.");
const target = "https://rhvyvpuqnsgrgacbwwqf.supabase.co";
const baseURL = "http://127.0.0.1:3118";
const out = ".next-dev-cloud/artisan-01";
fs.mkdirSync(out, { recursive: true });
const config = readEnvFile(".env.cloud.local");
validateSupabase(config, "cloud", JSON.parse(fs.readFileSync("config/dev-cloud-target.json", "utf8")));
if (config.SUPABASE_URL !== target) throw Error("Staging identity not confirmed.");
const check = (condition, message) => { if (!condition) throw Error(message); };
const auth = createClient(target, config.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false },
  global: { fetch: (url, options) => { check(new URL(url).origin === target, "Auth outside staging denied."); return fetch(url, { ...options, redirect: "error" }); } },
});
const { data: identity, error: identityError } = await auth.auth.signInWithPassword({ email: config.PLS_STAGING_PROVIDER_EMAIL, password: config.PLS_STAGING_PROVIDER_PASSWORD });
check(!identityError && identity.user?.app_metadata?.planetls_staging_test === true, "Permanent test identity not confirmed.");
await auth.auth.signOut();
const date = (day, hour) => new Date(2026, 10, day, hour).toISOString();
const fixtures = [
  { key: "future", title: "[TEST ARTISAN-01] Intervention à venir", status: "pending", scheduled_start: date(30, 9), scheduled_end: date(30, 10) },
  { key: "multi", title: "[TEST ARTISAN-01] Intervention sur plusieurs jours", status: "in_progress", scheduled_start: date(28, 22), scheduled_end: date(31, 6) },
  { key: "past", title: "[TEST ARTISAN-01] Intervention passée", status: "completed", scheduled_start: date(27, 8), scheduled_end: date(27, 10) },
];
const browser = await chromium.launch({ channel: "msedge" });
try {
  const context = await browser.newContext({ baseURL, viewport: { width: 1440, height: 1000 }, timezoneId: "Europe/Paris" });
  const page = await context.newPage();
  page.setDefaultTimeout(120_000);
  await page.goto("/login");
  await page.getByRole("button", { name: /^Artisan/ }).click();
  await page.waitForFunction(() => !document.querySelector("button[aria-busy='true']"));
  check(await page.locator("#email").inputValue() === config.PLS_STAGING_PROVIDER_EMAIL && await page.locator("#password").inputValue() === config.PLS_STAGING_PROVIDER_PASSWORD, "Test prefill mismatch.");
  await page.getByRole("button", { name: "Se connecter", exact: true }).click();
  await page.waitForURL("**/dashboard/provider", { waitUntil: "domcontentloaded" });
  const session = await page.evaluate(async () => (await fetch("/api/auth/session")).json());
  check(session.user?.role === "provider" && session.user.id === identity.user.id, "Authenticated provider identity mismatch.");
  const response = await context.request.get("/api/provider/interventions");
  check(response.status() === 200, "Intervention list unavailable.");
  const before = await response.json();
  check(Array.isArray(before.items) && before.interventions_schema_ready !== false, "Intervention schema unavailable.");
  const proof = { staging: true, permanentTestAccount: true, initialCount: before.items.length, emptyObserved: false, fixtures: [] };
  if (before.items.length === 0) {
    await page.goto("/dashboard/provider/planning");
    await page.getByText("Planning vide", { exact: true }).waitFor();
    await page.getByRole("button", { name: "Mois", exact: true }).click();
    for (const width of [390, 768, 1440]) {
      await page.setViewportSize({ width, height: 1000 });
      check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "Empty planning horizontal overflow.");
      await page.screenshot({ path: `${out}/empty-${width}.png`, fullPage: true });
    }
    proof.emptyObserved = true;
    console.log("Real staging empty state and month controls observed at 390/768/1440; no record yet created.");
  }
  for (const fixture of fixtures) {
    const matches = before.items.filter((item) => item.metadata?.test_suite === "ARTISAN-01" && item.metadata?.fixture_key === fixture.key);
    check(matches.length <= 1, "Duplicate fixtures detected; no automatic mutation.");
    let item = matches[0];
    if (!item) {
      check(!before.items.some((row) => row.title === fixture.title), "Ambiguous fixture title; no duplicate created.");
      const { key, ...fields } = fixture;
      const created = await context.request.post("/api/provider/interventions", { headers: { origin: baseURL }, data: {
        ...fields, priority: "normal", description: "Donnée fictive autorisée pour la recette du planning, sans client ou logement réel.",
        location_label: "Lieu de test — sans logement réel", metadata: { test_suite: "ARTISAN-01", fixture_key: key, permanent_test_data: true },
      } });
      check(created.status() === 201, `Fixture ${key} creation refused (HTTP ${created.status()}); no raw response logged.`);
      item = await created.json();
      console.log(`Fixture ${key}: created via the normal provider API.`);
    } else console.log(`Fixture ${fixture.key}: reused without mutation.`);
    check(item.provider_profile_id === session.user.id, "Fixture belongs to another profile.");
    proof.fixtures.push({ key: fixture.key, id: item.id, title: item.title, scheduled_start: item.scheduled_start, scheduled_end: item.scheduled_end, status: item.status });
    fs.writeFileSync(`${out}/fixtures.json`, JSON.stringify(proof, null, 2) + "\n");
  }
  check(new Set(proof.fixtures.map((item) => item.id)).size === 3, "Fixture ids are not distinct.");
  await page.goto("/dashboard/provider/planning");
  await page.getByRole("link", { name: fixtures[0].title, exact: true }).waitFor();
  console.log("Three authorized test interventions ready; no existing client/account/data modified.");
} finally { await browser.close(); }
