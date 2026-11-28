import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { pathToFileURL } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { getLocalSupabaseEnv } from "./local-supabase-env.mjs";
import { localFile, readEnvFile } from "./dev-environment.mjs";

export const personas = [
  { role: "owner", email: "owner@planetls.test", category: "proprietaire", label: "Propriétaire" },
  { role: "concierge", email: "concierge@planetls.test", category: "concierge", label: "Conciergerie" },
  { role: "provider", email: "artisan@planetls.test", category: "artisan", label: "Artisan" },
  { role: "admin", email: "admin@planetls.test", category: "admin", label: "Administration" },
];

export function mergeEnv(source, values) {
  const remaining = new Map(Object.entries(values));
  const lines = source.split(/\r?\n/).map((line) => {
    const key = line.match(/^\s*([A-Z0-9_]+)\s*=/)?.[1];
    if (!key || !Object.hasOwn(values, key)) return line;
    remaining.delete(key);
    return `${key}=${JSON.stringify(values[key])}`;
  });
  return `${lines.join("\n").replace(/\n*$/, "\n")}${[...remaining].map(([k, v]) => `${k}=${JSON.stringify(v)}\n`).join("")}`;
}

export async function setup() {
  if (process.env.NODE_ENV === "production") throw new Error("Initialisation interdite en production.");
  execFileSync("git", ["check-ignore", "--quiet", localFile], { stdio: "ignore", windowsHide: true });
  const source = fs.existsSync(localFile) ? fs.readFileSync(localFile) : Buffer.alloc(0);
  const text = new TextDecoder("utf-8", { fatal: true }).decode(source);
  if (source.subarray(0, 3).equals(Buffer.from([239, 187, 191]))) throw new Error(`${localFile} doit être UTF-8 sans BOM.`);
  const existing = readEnvFile(localFile, true);
  // CLI status is the sole authority. Never read database credentials from .env.
  const local = getLocalSupabaseEnv();
  const client = createClient(local.SUPABASE_URL, local.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: (url, options) => {
      if (new URL(url).origin !== "http://127.0.0.1:54321") throw new Error("Cible non locale refusée.");
      return fetch(url, { ...options, redirect: "error" });
    } },
  });
  const users = [];
  for (let page = 1; ; page++) {
    const { data, error } = await client.auth.admin.listUsers({ page, perPage: 100 });
    if (error) throw new Error("Lecture Auth locale impossible.");
    users.push(...data.users);
    if (data.users.length < 100) break;
  }
  const { data: profiles, error } = await client.from("profiles").select("id,email,role,category,status,onboarding_complete");
  if (error) throw new Error("Lecture des profils locaux impossible.");
  const values = {};
  const plans = personas.map((persona) => {
    const prefix = `PLS_LOCAL_${persona.role.toUpperCase()}`;
    const email = (existing[`${prefix}_EMAIL`] || persona.email).toLowerCase();
    if (!/^[^@\s]+@planetls\.test$/.test(email)) throw new Error(`${prefix}_EMAIL : utilisez une adresse de test @planetls.test.`);
    const user = users.find((u) => u.email?.toLowerCase() === email);
    const matches = profiles.filter((p) => p.email?.toLowerCase() === email || (user && p.id === user.id));
    if ((user && (user.app_metadata?.planetls_local_dev !== true || !user.email_confirmed_at)) || matches.length > 1 ||
        matches.some((p) => !user || p.id !== user.id || p.email?.toLowerCase() !== email || p.role !== persona.role || p.category !== persona.category || p.status !== "active" || !p.onboarding_complete)) {
      throw new Error(`Incohérence ${persona.role} : compte/profil existant conservé, intervention manuelle requise.`);
    }
    const password = existing[`${prefix}_PASSWORD`] || (!user ? randomBytes(24).toString("base64url") : null);
    if (!password) throw new Error(`Mot de passe local absent pour ${persona.role} ; aucune réinitialisation effectuée.`);
    values[`${prefix}_EMAIL`] = email;
    values[`${prefix}_PASSWORD`] = password;
    return { ...persona, email, password, user, profile: matches[0] };
  });
  if (new Set(plans.map((p) => p.email)).size !== plans.length) throw new Error("Les quatre adresses doivent être distinctes.");
  for (const plan of plans.filter((p) => p.user)) {
    const auth = createClient(local.SUPABASE_URL, local.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: (url, options) => {
        if (new URL(url).origin !== "http://127.0.0.1:54321") throw new Error("Cible non locale refusée.");
        return fetch(url, { ...options, redirect: "error" });
      } },
    });
    const { error } = await auth.auth.signInWithPassword({ email: plan.email, password: plan.password });
    if (error) throw new Error(`Mot de passe configuré refusé pour ${plan.role} ; compte conservé sans réinitialisation.`);
    await auth.auth.signOut();
  }
  // Save credentials before account creation so a partial failure can be resumed.
  fs.writeFileSync(localFile, mergeEnv(text, values), { encoding: "utf8", mode: 0o600 });
  for (const plan of plans) {
    const { data: category, error: categoryError } = await client.from("categories").select("key").eq("key", plan.category).maybeSingle();
    if (categoryError) throw new Error("Lecture des catégories impossible.");
    if (!category) {
      const { error } = await client.from("categories").insert({ key: plan.category, label: plan.label });
      if (error) throw new Error(`Création de catégorie impossible : ${plan.role}.`);
    }
    let user = plan.user;
    if (!user) {
      const { data, error } = await client.auth.admin.createUser({
        email: plan.email, password: plan.password, email_confirm: true,
        app_metadata: { planetls_local_dev: true }, user_metadata: { role: plan.role },
      });
      if (error || !data.user) throw new Error(`Création Auth impossible : ${plan.role}.`);
      user = data.user;
    }
    if (!plan.profile) {
      const { error } = await client.from("profiles").insert({
        id: user.id, email: plan.email, role: plan.role, category: plan.category,
        username: `dev-${plan.role}`, first_name: "Test", last_name: plan.label,
        status: "active", onboarding_complete: true,
      });
      if (error) throw new Error(`Création du profil impossible : ${plan.role}.`);
    }
    console.log(`${plan.role} : ${plan.user && plan.profile ? "déjà présent, conservé" : "initialisé"} (${plan.email})`);
  }
  console.log("Configuration locale enregistrée sans afficher les mots de passe. Lancez npm run dev:local.");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  setup().catch((error) => { console.error(error.message); process.exitCode = 1; });
}
