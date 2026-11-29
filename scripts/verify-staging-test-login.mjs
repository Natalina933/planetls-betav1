import fs from "node:fs";
import { pathToFileURL } from "node:url";
import { chromium } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { readEnvFile, validateSupabase } from "./dev-environment.mjs";

const roles = ["owner", "concierge", "provider", "admin"];
const labels = ["Propriétaire", "Conciergerie", "Artisan", "Administration"];
const check = (value, message) => { if (!value) throw new Error(message); };

export async function verifyStagingLogin() {
  const config = readEnvFile(".env.cloud.local");
  validateSupabase(config, "cloud", JSON.parse(fs.readFileSync("config/dev-cloud-target.json", "utf8")));
  const target = "https://rhvyvpuqnsgrgacbwwqf.supabase.co";
  check(config.SUPABASE_URL === target, "Cible staging attendue non confirmée.");
  const port = process.env.PLS_LOGIN_RECIPE_PORT || "3118";
  check(/^\d+$/.test(port) && Number(port) >= 1024 && Number(port) <= 65535, "Port invalide.");
  const baseURL = `http://127.0.0.1:${port}`;
  const personas = roles.map((role, index) => ({ role, label: labels[index],
    email: config[`PLS_STAGING_${role.toUpperCase()}_EMAIL`],
    password: config[`PLS_STAGING_${role.toUpperCase()}_PASSWORD`],
  }));
  check(personas.every((p) => p.email && p.password), "Configuration staging incomplète.");
  check(new Set(personas.map((p) => p.password)).size === 4, "Mots de passe distincts requis.");
  const report = { date: "2026-11-29", target: "staging", simulated: false, selections: [], roles: [], rls: [] };
  const browser = await chromium.launch({ channel: "msedge" });
  try {
    const context = await browser.newContext({ baseURL, viewport: { width: 1440, height: 1000 } });
    const page = await context.newPage();
    page.setDefaultTimeout(90_000);
    await page.goto("/login?workspace=owner");
    await page.getByRole("button", { name: /^Administration/ }).waitFor();
    check(await page.locator("#password").inputValue() === "", "Mot de passe reçu avant sélection.");
    const discovery = await page.evaluate(async () => {
      const response = await fetch("/api/auth/dev-workspace-login");
      const payload = await response.json();
      return { status: response.status, enabled: payload.enabled, count: payload.workspaces?.length,
        secret: Object.hasOwn(payload, "password") || Object.hasOwn(payload, "email") };
    });
    check(discovery.status === 200 && discovery.enabled && discovery.count === 4 && !discovery.secret, "Découverte privée incorrecte.");
    report.anonymousProfileApiStatus = (await context.request.get("/api/profiles/current")).status();
    check(report.anonymousProfileApiStatus === 401, "Découverte privée : profil accessible sans session.");
    async function select(persona) {
      await page.getByRole("button", { name: new RegExp(`^${persona.label}`) }).click();
      await page.waitForFunction(() => !document.querySelector("button[aria-busy='true']"));
      // Compare in memory; no assertion output can print credentials.
      check(await page.locator("#email").inputValue() === persona.email, `${persona.role} : adresse non préremplie.`);
      check(await page.locator("#password").inputValue() === persona.password, `${persona.role} : mot de passe non prérempli.`);
      check(await page.locator("#password").getAttribute("type") === "password", "Mot de passe non masqué.");
    }
    for (const persona of [...personas, personas[0]]) {
      await select(persona);
      report.selections.push(persona.role);
    }
    console.log("API réelle : cinq sélections successives, deux champs remplacés, quatre mots de passe distincts, GET sans secret.");
    for (const persona of personas) {
      await page.goto("/login");
      await select(persona);
      // The actual profile fetch starts in a hydrated React effect. Waiting for
      // it avoids clicking server-rendered menu buttons before their handlers exist.
      const browserProfileReady = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/profiles/current");
      await page.getByRole("button", { name: "Se connecter", exact: true }).click();
      const outcome = await Promise.race([
        page.waitForURL(`**/dashboard/${persona.role}`, { waitUntil: "domcontentloaded", timeout: 120_000 }).then(() => "dashboard"),
        page.getByText("Email ou mot de passe incorrect", { exact: true }).waitFor({ timeout: 120_000 }).then(() => "rejected"),
      ]);
      if (outcome === "rejected") {
        report.roles.push({ role: persona.role, prefill: true, login: false, session: false, dashboardRedirect: false, isolation: "non validée sans session", logout: "non applicable sans session" });
        console.log(`${persona.role} : préremplissage réel validé, session PlanetLS refusée ; redirection/déconnexion/isolation non validées.`);
        continue;
      }
      const session = await page.evaluate(async () => (await fetch("/api/auth/session")).json());
      check(session.user?.role === persona.role && session.user?.email === persona.email, `${persona.role} : session incorrecte.`);
      await (await browserProfileReady).finished();
      const isolation = [];
      for (const other of roles.filter((role) => role !== persona.role)) {
        const response = await context.request.get(`/dashboard/${other}`, { maxRedirects: 0 });
        check(response.status() === 307 && new URL(response.headers().location, baseURL).pathname === `/dashboard/${persona.role}`, `${persona.role} : isolation dashboard refusée.`);
        isolation.push(other);
      }
      // A protected read endpoint verifies server authorization without mutation.
      const adminResponse = await context.request.get("/api/admin/overview");
      const adminStatus = adminResponse.status();
      if (persona.role !== "admin") check(adminStatus === 403, `${persona.role} : endpoint admin non refusé.`);
      const profileResponse = await context.request.get("/api/profiles/current");
      const currentProfileStatus = profileResponse.status();
      if (currentProfileStatus === 200) {
        const profile = await profileResponse.json();
        check(profile.id === session.user.id && profile.role === persona.role && !Object.hasOwn(profile, "password"), `${persona.role} : profil courant incohérent ou secret exposé.`);
      }
      console.log(`${persona.role} : session et redirection atteintes, profil courant HTTP ${currentProfileStatus} ; vérification de la déconnexion.`);
      await page.getByRole("button", { name: /^Menu du compte de/ }).click();
      console.log(`${persona.role} : menu de compte ouvert.`);
      await page.getByRole("menuitem", { name: "Se déconnecter", exact: true }).click();
      await page.waitForURL((url) => ["/", "/home", "/login"].includes(url.pathname), { waitUntil: "domcontentloaded" });
      await page.waitForFunction(async () => !(await (await fetch("/api/auth/session")).json())?.user);
      const after = await context.request.get(`/dashboard/${persona.role}`, { maxRedirects: 0 });
      check(after.status() === 307 && new URL(after.headers().location, baseURL).pathname === "/login", `${persona.role} : accès après déconnexion.`);
      report.roles.push({ role: persona.role, prefill: true, login: true, dashboardRedirect: true, session: true, deniedForeignDashboards: isolation, adminApiStatus: adminStatus, currentProfileStatus, logout: true });
      console.log(`${persona.role} : préremplissage, connexion réelle, session, redirection, trois refus inter-espaces et déconnexion validés ; API admin HTTP ${adminStatus}, profil HTTP ${currentProfileStatus}.`);
    }
    await context.close();
  } finally { await browser.close(); }
  // Independent Supabase sessions test actual RLS with the anon key, never service_role.
  const clients = [];
  try {
    const anonymous = createClient(target, config.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
    const anonProfiles = await anonymous.from("profiles").select("id").limit(1);
    report.anonymousProfilesDenied = !anonProfiles.error && anonProfiles.data?.length === 0;
    check(report.anonymousProfilesDenied, "Découverte privée : lecture anonyme des profils non refusée.");
    for (const persona of personas) {
      const client = createClient(target, config.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
        auth: { persistSession: false, autoRefreshToken: false },
        global: { fetch: (url, options) => {
          check(new URL(url).origin === target, "Destination RLS hors staging.");
          return fetch(url, { ...options, redirect: "error" });
        } },
      });
      const { data, error } = await client.auth.signInWithPassword({ email: persona.email, password: persona.password });
      check(!error && data.user?.app_metadata?.planetls_staging_test === true, `${persona.role} : session Supabase dédiée refusée.`);
      clients.push({ role: persona.role, client, id: data.user.id, factors: data.user.factors?.length || 0 });
    }
    for (const current of clients) {
      const own = await current.client.from("profiles").select("id,role").eq("id", current.id);
      const otherIds = clients.filter((item) => item.id !== current.id).map((item) => item.id);
      const foreign = await current.client.from("profiles").select("id,role").in("id", otherIds);
      report.rls.push({ role: current.role, supabaseAuth: true, ownAllowed: !own.error && own.data?.length === 1,
        foreignReadError: Boolean(foreign.error), foreignVisibleCount: foreign.data?.length || 0, enrolledFactors: current.factors });
      console.log(`${current.role} : RLS profil propre ${!own.error && own.data?.length === 1 ? "accessible" : "refusé"}, ${foreign.data?.length || 0} profils de test étrangers visibles, ${current.factors} facteur(s) MFA inscrit(s).`);
    }
  } finally {
    for (const item of clients) {
      const { error } = await item.client.auth.signOut();
      const { data } = await item.client.auth.getSession();
      const result = report.rls.find((entry) => entry.role === item.role);
      if (result) result.supabaseLogout = !error && data.session === null;
      check(!error && data.session === null, `${item.role} : déconnexion Supabase refusée.`);
    }
  }
  fs.writeFileSync(`.next-dev-cloud-${port}/p2-08-real-validation.json`, JSON.stringify(report, null, 2) + "\n", "utf8");
  console.log("Preuves réelles sans secrets enregistrées dans le cache privé ignoré. Aucun verdict global MFA/RLS déduit.");
  if (report.roles.some((item) => !item.login || item.currentProfileStatus !== 200) || report.rls.some((item) => !item.ownAllowed || item.foreignVisibleCount !== 0 || item.foreignReadError)) {
    process.exitCode = 1;
    console.log("RECETTE PARTIELLE : authentification Supabase et préremplissage validés ; blocage réel des profils/sessions PlanetLS.");
  }
  return report;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.argv.includes("--real-staging")) throw new Error("Recette distante explicite requise : --real-staging.");
  verifyStagingLogin().catch((error) => {
    // Playwright errors may contain input values: never print the raw exception.
    const safe = error instanceof Error && /^(owner|concierge|provider|admin) :|^Mot de passe|^Découverte|^Destination|^Cible|^Configuration|^Port invalide/.test(error.message);
    console.error(safe ? error.message : `Recette réelle interrompue (${error instanceof Error ? error.name : "erreur"}, opération ${error instanceof Error ? error.message.split(":")[0].replace(/[^a-zA-Z.]/g, "").slice(0, 50) : "inconnue"}) ; détails bruts masqués.`);
    process.exitCode = 1;
  });
}
