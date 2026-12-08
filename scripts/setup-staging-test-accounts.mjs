import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { pathToFileURL } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { cloudFile, readEnvFile, validateSupabase } from "./dev-environment.mjs";
import { mergeEnv } from "./setup-local-dev.mjs";

const stagingRef = "rhvyvpuqnsgrgacbwwqf";
const personas = [
  { role: "owner", category: "proprietaire", label: "Propriétaire" },
  { role: "concierge", category: "concierge", label: "Conciergerie" },
  { role: "provider", category: "artisan", label: "Artisan" },
  { role: "admin", category: "admin", label: "Administration" },
];
const fingerprint = (value) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const individualAccounts = new Map([
  ["owner-b", {
    role: "owner", category: "proprietaire", label: "Propriétaire B",
    email: "planetls-staging-test-owner-b@planetls.test",
    username: "staging-test-owner-b", prefix: "PLS_STAGING_OWNER_B",
  }],
]);
const profileFields = "id,email,username,role,category,status,onboarding_complete";

export async function provisionIndividualAccount({ account, apply, client, findAuth, credentials }) {
  const persona = individualAccounts.get(account);
  if (!persona) throw new Error("Compte de recette individuel inconnu.");
  const { email, username } = persona;
  const profileQuery = () => client.from("profiles").select(profileFields);
  const readProfile = async (id) => {
    const { data, error } = await profileQuery().eq(id ? "id" : "email", id || email).maybeSingle();
    if (error) throw new Error("Lecture ciblée du profil impossible.");
    return data;
  };
  const assertIdentity = (user, profile) => {
    assertTestIdentity(user, profile, persona, email);
    if (user && (user.email !== email || user.role !== "authenticated" ||
        user.user_metadata?.role !== persona.role ||
        user.app_metadata?.planetls_fixture_account !== account ||
        user.app_metadata?.is_test_account !== true)) throw new Error("Identité Auth de recette non confirmée.");
    if (profile && profile.username !== username) throw new Error("Nom de profil de recette incohérent.");
  };
  const readState = (user, profile, password) => {
    if (!user) return "absent";
    if (!password) throw new Error("Accès privé manquant. Aucune réinitialisation.");
    const banned = Date.parse(user.banned_until ?? "") > Date.now();
    const state = user.app_metadata?.planetls_fixture_state;
    if (state === "pending" && banned) return profile ? "profile_ready" : "auth_ready";
    if (state === "ready" && !banned && profile) return "ready";
    throw new Error("État ou suspension de l’authentification incohérents. Reprise refusée.");
  };
  const { data: category, error: categoryError } = await client.from("categories").select("key").eq("key", persona.category).maybeSingle();
  if (categoryError || category?.key !== persona.category) throw new Error("Catégorie propriétaire staging indisponible.");
  let user = await findAuth(email);
  let profile = await readProfile();
  const { data: named, error: nameError } = await profileQuery().eq("username", username).maybeSingle();
  if (nameError || (named && named.id !== profile?.id)) throw new Error("Nom du profil indisponible ou ambigu.");
  assertIdentity(user, profile);
  const password = credentials.read(persona);
  const state = readState(user, profile, password);
  if (!apply || state === "ready") return { state, changed: false };

  if (!user) {
    const secret = password || credentials.save(persona);
    const { data, error } = await client.auth.admin.createUser({
      email, password: secret, email_confirm: true, ban_duration: "87600h",
      app_metadata: {
        planetls_staging_test: true, is_test_account: true, environment: "staging",
        planetls_fixture_account: account, planetls_fixture_state: "pending",
      },
      user_metadata: { role: persona.role, first_name: "Test permanent PlanetLS", last_name: persona.label },
    });
    if (error || !data?.user) throw new Error("Création Auth non confirmée. Relancer la simulation avant toute reprise.");
    user = data.user;
    assertIdentity(user, null);
    if (readState(user, null, secret) !== "auth_ready") throw new Error("Suspension de l’authentification non confirmée.");
    profile = await readProfile(user.id);
    assertIdentity(user, profile);
  }

  if (!profile) {
    const { error } = await client.from("profiles").insert({
      id: user.id, email, username, role: persona.role, category: persona.category,
      first_name: "Test permanent PlanetLS", last_name: persona.label, status: "active",
      onboarding_complete: true, onboarding_completed_at: new Date().toISOString(),
    });
    if (error) throw new Error("Auth créé et suspendu. Profil non confirmé. Relancer en mode simulation.");
    profile = await readProfile(user.id);
    if (!profile) throw new Error("Auth suspendu. Profil absent après création.");
    assertIdentity(user, profile);
  }

  const { data: current, error: lookupError } = await client.auth.admin.getUserById(user.id);
  if (lookupError || !current?.user) throw new Error("Profil prêt. Auth non relu, activation suspendue.");
  assertIdentity(current.user, profile);
  const currentState = readState(current.user, profile, password || credentials.read(persona));
  if (currentState === "ready") return { state: "ready", changed: false };
  const { data, error } = await client.auth.admin.updateUserById(user.id, {
    ban_duration: "none", app_metadata: { planetls_fixture_state: "ready" },
  });
  if (error || !data?.user) throw new Error("Profil prêt. Activation Auth non confirmée. Relancer la simulation.");
  assertIdentity(data.user, profile);
  if (readState(data.user, profile, credentials.read(persona)) !== "ready") throw new Error("Activation Auth non confirmée.");
  return { state: "ready", changed: true };
}

export function assertTestIdentity(user, profile, persona, email) {
  if (user && (user.app_metadata?.planetls_staging_test !== true ||
      user.app_metadata?.environment !== "staging" || !user.email_confirmed_at)) {
    throw new Error(`${persona.role} : identité existante non qualifiée, aucune modification autorisée.`);
  }
  if (profile && (!user || profile.id !== user.id || profile.email?.toLowerCase() !== email ||
      profile.role !== persona.role || profile.category !== persona.category ||
      profile.status !== "active" || profile.onboarding_complete !== true)) {
    throw new Error(`${persona.role} : profil existant incohérent, conservé sans modification.`);
  }
}

export async function setupStagingTestAccounts(apply = false, account) {
  if (process.env.NODE_ENV === "production" || process.env.VERCEL) throw new Error("Exécution hébergée interdite.");
  execFileSync("git", ["check-ignore", "--quiet", cloudFile], { stdio: "ignore", windowsHide: true });
  const config = readEnvFile(cloudFile);
  const review = JSON.parse(fs.readFileSync("config/dev-cloud-target.json", "utf8"));
  validateSupabase(config, "cloud", review);
  const origin = `https://${stagingRef}.supabase.co`;
  if (config.SUPABASE_URL !== origin || review.developmentProjectRef !== stagingRef) throw new Error("Cible staging attendue non confirmée.");
  // Every HTTP request is pinned, including writes. No redirect to another target.
  const guardedFetch = (url, options) => {
    validateSupabase(config, "cloud", review);
    if (new URL(url).origin !== origin) throw new Error("Destination hors staging refusée.");
    return fetch(url, { ...options, redirect: "error" });
  };
  const client = createClient(origin, config.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: guardedFetch },
  });
  if (account) {
    async function findAuth(email) {
      const url = new URL("/auth/v1/admin/users", origin);
      url.searchParams.set("filter", email);
      url.searchParams.set("page", "1");
      url.searchParams.set("per_page", "2");
      const key = config.SUPABASE_SERVICE_ROLE_KEY;
      const response = await guardedFetch(url, {
        headers: { apikey: key, Authorization: `Bearer ${key}` },
        signal: AbortSignal.timeout(15000),
      });
      if (!response.ok) throw new Error("Lecture Auth filtrée impossible.");
      const { users } = await response.json();
      if (!Array.isArray(users) || users.length > 1 || users.some((user) => user.email !== email)) {
        throw new Error("Résultat Auth ambigu ou filtre indisponible.");
      }
      return users[0];
    }
    const credentials = {
      read({ prefix, email }) {
        const values = readEnvFile(cloudFile);
        const storedEmail = values[`${prefix}_EMAIL`];
        const password = values[`${prefix}_PASSWORD`];
        if ((storedEmail || password) && (storedEmail !== email || !password)) {
          throw new Error("Configuration privée du compte individuel incohérente.");
        }
        return password;
      },
      save(persona) {
        if (credentials.read(persona)) throw new Error("Accès privé déjà présent. Relancer la simulation.");
        const { prefix, email } = persona;
        const password = randomBytes(32).toString("base64url");
        fs.appendFileSync(cloudFile, `\n${prefix}_EMAIL=${JSON.stringify(email)}\n${prefix}_PASSWORD=${JSON.stringify(password)}\n`, "utf8");
        return password;
      },
    };
    const lockPath = "test-results/staging-test-accounts.lock";
    let lock;
    if (apply) {
      execFileSync("git", ["check-ignore", "--quiet", lockPath], { stdio: "ignore", windowsHide: true });
      fs.mkdirSync("test-results", { recursive: true });
      lock = fs.openSync(lockPath, "wx");
    }
    try {
      const result = await provisionIndividualAccount({ account, apply, client, findAuth, credentials });
      console.log(account + " : " + ({
        absent: "création Auth suspendue, profil puis activation prévus",
        auth_ready: "Auth suspendu confirmé, profil puis activation à reprendre",
        profile_ready: "profil confirmé, activation Auth à reprendre",
        ready: "compte Auth actif et profil propriétaire confirmés",
      })[result.state] + (apply ? "." : " (simulation sans écriture)."));
    } finally {
      if (lock !== undefined) {
        fs.closeSync(lock);
        fs.unlinkSync(lockPath);
      }
    }
    return;
  }
  async function inventory() {
    const users = [];
    for (let page = 1; ; page++) {
      if (page > 100) throw new Error("Limite de pagination atteinte.");
      const { data, error } = await client.auth.admin.listUsers({ page, perPage: 100 });
      if (error) throw new Error("Inventaire Auth staging impossible.");
      users.push(...data.users);
      if (data.users.length < 100) break;
    }
    const { data: profiles, error } = await client.from("profiles").select("*").order("id");
    if (error) throw new Error("Inventaire profils staging impossible.");
    return { users, profiles };
  }
  const before = await inventory();
  const { data: categories, error: categoryError } = await client.from("categories").select("key");
  if (categoryError || personas.some((p) => !categories.some((c) => c.key === p.category))) {
    throw new Error("Catégories staging absentes : aucun référentiel ne sera modifié.");
  }
  const values = { WORKSPACE_QUICK_LOGIN_ENABLED: "true" };
  const plans = personas.map((persona) => {
    const prefix = `PLS_STAGING_${persona.role.toUpperCase()}`;
    const email = `planetls-staging-test-${persona.role}@planetls.test`;
    if (config[`${prefix}_EMAIL`] && config[`${prefix}_EMAIL`].toLowerCase() !== email) {
      throw new Error(`${persona.role} : configuration préexistante différente, conservée.`);
    }
    const matches = before.users.filter((u) => u.email?.toLowerCase() === email);
    if (matches.length > 1) throw new Error(`${persona.role} : identité ambiguë.`);
    const user = matches[0];
    const profiles = before.profiles.filter((p) => p.email?.toLowerCase() === email || (user && p.id === user.id));
    if (profiles.length > 1) throw new Error(`${persona.role} : profils ambigus.`);
    assertTestIdentity(user, profiles[0], persona, email);
    const password = config[`${prefix}_PASSWORD`] || (!user ? randomBytes(32).toString("base64url") : null);
    if (!password) throw new Error(`${persona.role} : mot de passe privé manquant, aucune réinitialisation.`);
    values[`${prefix}_EMAIL`] = email;
    values[`${prefix}_PASSWORD`] = password;
    return { ...persona, email, password, user, profile: profiles[0] };
  });
  if (new Set(plans.map((p) => p.password)).size !== 4) throw new Error("Quatre mots de passe distincts obligatoires.");
  for (const plan of plans) console.log(`${plan.role} : ${plan.user ? "compte dédié présent" : "création prévue"}, ${plan.profile ? "profil présent" : "profil prévu"}.`);
  if (!apply) { console.log("Prévisualisation staging terminée ; aucune écriture distante."); return; }
  // Persist before creation: a partial failure reuses the same credentials.
  fs.writeFileSync(cloudFile, mergeEnv(fs.readFileSync(cloudFile, "utf8"), values), { encoding: "utf8", mode: 0o600 });
  for (const plan of plans) {
    let user = plan.user;
    if (!user) {
      const { data, error } = await client.auth.admin.createUser({
        email: plan.email, password: plan.password, email_confirm: true,
        app_metadata: { planetls_staging_test: true, is_test_account: true, environment: "staging", purpose: "PlanetLS permanent P2-08" },
        user_metadata: { role: plan.role, first_name: "Test permanent PlanetLS", last_name: plan.label },
      });
      if (error || !data.user) throw new Error(`${plan.role} : création Auth refusée ; secrets conservés pour reprise.`);
      user = data.user;
    }
    // An Auth trigger may already have created a profile. Never overwrite it.
    const { data: current, error: lookupError } = await client.from("profiles").select("*").eq("id", user.id).maybeSingle();
    if (lookupError) throw new Error(`${plan.role} : lecture du profil impossible.`);
    assertTestIdentity(user, current, plan, plan.email);
    if (!current) {
      const { error } = await client.from("profiles").insert({
        id: user.id, email: plan.email, role: plan.role, category: plan.category,
        username: `staging-test-${plan.role}`, first_name: "Test permanent PlanetLS", last_name: plan.label,
        status: "active", onboarding_complete: true, onboarding_completed_at: new Date().toISOString(),
      });
      if (error) throw new Error(`${plan.role} : création du profil refusée ; aucune modification de schéma.`);
    }
    console.log(`${plan.role} : compte et profil dédiés prêts, secret privé conservé.`);
  }
  const after = await inventory();
  const newEmails = new Set(plans.map((p) => p.email));
  const existingUsers = (items) => items.filter((u) => !newEmails.has(u.email?.toLowerCase())).sort((a, b) => a.id.localeCompare(b.id));
  const existingProfiles = (items) => items.filter((p) => !newEmails.has(p.email?.toLowerCase()));
  if (fingerprint(existingUsers(before.users)) !== fingerprint(existingUsers(after.users)) ||
      fingerprint(existingProfiles(before.profiles)) !== fingerprint(existingProfiles(after.profiles))) {
    throw new Error("Inventaire initial modifié : arrêt, aucune correction automatique.");
  }
  console.log(`Staging vérifié : ${after.users.length} utilisateurs Auth, ${after.profiles.length} profils ; comptes/profils préexistants inchangés.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const apply = args.includes("--apply-staging-test-accounts");
  const selected = args.filter((arg) => arg !== "--apply-staging-test-accounts");
  const valid = selected.length === 0 || (selected.length === 2 && selected[0] === "--account" && individualAccounts.has(selected[1]));
  (!valid ? Promise.reject(new Error("Utilisation : --account owner-b [--apply-staging-test-accounts]."))
    : setupStagingTestAccounts(apply, selected[1])).catch((error) => {
    console.error(error instanceof Error ? error.message : "Initialisation staging refusée.");
    process.exitCode = 1;
  });
}
