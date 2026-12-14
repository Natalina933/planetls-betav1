import fs from "node:fs";
import dotenv from "dotenv";
import { assertLocalSupabaseUrl } from "./local-supabase-env.mjs";

export const cloudFile = ".env.cloud.local";
export const localFile = ".env.supabase-local.local";
export const supabaseKeys = ["NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY"];

export function inheritedSupabaseOverrides(inherited, config) {
  return supabaseKeys.filter((key) => Object.entries(inherited).some(
    ([name, value]) => name.toUpperCase() === key && value !== undefined && value !== config[key],
  ));
}

export function readEnvFile(file, optional = false) {
  if (optional && !fs.existsSync(file)) return {};
  const buffer = fs.readFileSync(file);
  if (buffer.subarray(0, 3).equals(Buffer.from([239, 187, 191]))) throw new Error(`${file} : BOM interdit.`);
  const text = new TextDecoder("utf-8", { fatal: true }).decode(buffer);
  const names = [...text.matchAll(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/gm)].map((m) => m[1]);
  if (new Set(names).size !== names.length) throw new Error(`${file} : variable dupliquée, configuration ambiguë.`);
  return dotenv.parse(text);
}

function jwtClaims(key) {
  try { return JSON.parse(Buffer.from(key.split(".")[1], "base64url").toString("utf8")); }
  catch { throw new Error("Clé Supabase JWT non identifiable : démarrage refusé."); }
}

export function validateSupabase(config, mode, review) {
  if (supabaseKeys.some((key) => !config[key])) throw new Error("Configuration Supabase incomplète.");
  if (config.SUPABASE_URL !== config.NEXT_PUBLIC_SUPABASE_URL) throw new Error("URL Auth/données/Storage incohérentes.");
  const url = new URL(config.SUPABASE_URL);
  if (mode === "cloud" && review?.productionProjectRefs?.includes(url.hostname.split(".")[0])) {
    throw new Error("CLOUD BLOQUÉ : projet de production explicitement interdit. Configurez les URL et clés de staging dans .env.cloud.local.");
  }
  const anon = jwtClaims(config.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  const service = jwtClaims(config.SUPABASE_SERVICE_ROLE_KEY);
  if (anon.role !== "anon" || service.role !== "service_role" || config.NEXT_PUBLIC_SUPABASE_ANON_KEY === config.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error("Rôles des clés Supabase incohérents.");
  }
  if (mode === "local") {
    assertLocalSupabaseUrl(config.SUPABASE_URL);
    if (anon.ref || service.ref || anon.iss !== "supabase-demo" || service.iss !== "supabase-demo") {
      throw new Error("Clés locales non reconnues : une paire de clés Cloud est interdite en mode LOCAL.");
    }
  } else {
    if (url.protocol !== "https:" || !/^[a-z0-9]+\.supabase\.co$/.test(url.hostname) || url.pathname !== "/" || url.search || url.hash || url.username || url.password) {
      throw new Error("URL Cloud non canonique.");
    }
    const ref = url.hostname.split(".")[0];
    if (anon.ref !== ref || service.ref !== ref) throw new Error("Clés et projet Cloud différents.");
    if (review?.status !== "confirmed-development" || review.developmentProjectRef !== ref ||
        !Array.isArray(review.productionProjectRefs) || !review.productionProjectRefs.length ||
        review.productionProjectRefs.includes(ref) || !review.evidence?.trim()) {
      throw new Error("CLOUD BLOQUÉ : cible de développement et séparation de production non démontrées (config/dev-cloud-target.json).");
    }
  }
}

export function buildDevEnvironment({ mode, config, review, credentials = {}, inherited = {}, port = "3000", sessionSecret }) {
  const hostedOrProduction = Object.entries(inherited).some(([key, value]) =>
    (key.toUpperCase() === "NODE_ENV" && value === "production") || (key.toUpperCase() === "VERCEL" && value),
  );
  if (!["local", "cloud"].includes(mode) || hostedOrProduction) throw new Error("Lanceur réservé au développement sur localhost.");
  if (!/^\d+$/.test(port) || Number(port) < 1024 || Number(port) > 65535) throw new Error("Port de développement invalide.");
  validateSupabase(config, mode, review);
  if (!sessionSecret) throw new Error("Secret de session de développement absent.");
  const origin = `http://127.0.0.1:${port}`;
  // The selected, validated source owns these values. Windows environment names
  // are case-insensitive: remove inherited aliases before spawning the child.
  // Never modify process.env, the caller's object, the registry or VS Code.
  const owned = new Set([...supabaseKeys,
    "PLANETLS_DEV_LAUNCHER", "PLANETLS_DEV_TARGET", "NODE_ENV", "PLANETLS_DEV_MODE", "NEXTAUTH_URL", "AUTH_URL", "NEXT_PUBLIC_SITE_URL",
    "AUTH_SECRET", "NEXTAUTH_SECRET", "WORKSPACE_QUICK_LOGIN_ENABLED", "LOCAL_E2E_MODE",
    "TARGET_EMAIL", "ADMIN_EMAIL", "WORKSPACE_PASSWORD", "ADMIN_PASSWORD", "NEXT_DIST_DIR", "PLANETLS_STAGING_MFA_APPROVED",
    ...["LOCAL", "STAGING"].flatMap((scope) => ["OWNER", "CONCIERGE", "PROVIDER", "ADMIN"].flatMap((role) =>
      ["EMAIL", "PASSWORD"].map((field) => `PLS_${scope}_${role}_${field}`))),
  ]);
  const stagingMfaRequested = mode === "cloud" && credentials.PLANETLS_ADMIN_MFA === "staging-pilot";
  const cloudMfaRequired = mode === "cloud" && credentials.PLANETLS_ADMIN_MFA_REQUIRED === "true";
  if (stagingMfaRequested) owned.add("PLANETLS_ADMIN_MFA");
  if (cloudMfaRequired) owned.add("PLANETLS_ADMIN_MFA_REQUIRED");
  const preserved = Object.fromEntries(Object.entries(inherited).filter(([key]) => !owned.has(key.toUpperCase())));
  const env = { ...preserved, ...Object.fromEntries(supabaseKeys.map((key) => [key, config[key]])),
    NODE_ENV: "development", PLANETLS_DEV_MODE: mode,
    PLANETLS_DEV_LAUNCHER: "approved-loopback", PLANETLS_DEV_TARGET: config.SUPABASE_URL,
    NEXTAUTH_URL: origin, AUTH_URL: origin, NEXT_PUBLIC_SITE_URL: origin,
    AUTH_SECRET: sessionSecret, NEXTAUTH_SECRET: sessionSecret,
    WORKSPACE_QUICK_LOGIN_ENABLED: credentials.WORKSPACE_QUICK_LOGIN_ENABLED === "true" ? "true" : "false",
    LOCAL_E2E_MODE: "false", TARGET_EMAIL: "", ADMIN_EMAIL: "", WORKSPACE_PASSWORD: "", ADMIN_PASSWORD: "",
    NEXT_DIST_DIR: mode === "local" ? ".next-dev-local" : ".next-dev-cloud",
    PLANETLS_STAGING_MFA_APPROVED: stagingMfaRequested && cloudMfaRequired ? "true" : "false",
  };
  if (stagingMfaRequested) env.PLANETLS_ADMIN_MFA = "staging-pilot";
  if (cloudMfaRequired) env.PLANETLS_ADMIN_MFA_REQUIRED = "true";
  for (const role of ["OWNER", "CONCIERGE", "PROVIDER", "ADMIN"]) {
    for (const field of ["EMAIL", "PASSWORD"]) {
      for (const scope of ["LOCAL", "STAGING"]) {
        const key = `PLS_${scope}_${role}_${field}`;
        env[key] = scope === (mode === "local" ? "LOCAL" : "STAGING") ? credentials[key] || "" : "";
      }
    }
  }
  return env;
}
