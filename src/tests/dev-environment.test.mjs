import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildDevEnvironment, readEnvFile, supabaseKeys, inheritedSupabaseOverrides } from "../../scripts/dev-environment.mjs";

const jwt = (role, ref = "developmentfixture") => `fixture.${Buffer.from(JSON.stringify({ role, ref, iss: "supabase" })).toString("base64url")}.fixture`;
const config = (url = "https://developmentfixture.supabase.co", ref = "developmentfixture") => ({
  SUPABASE_URL: url, NEXT_PUBLIC_SUPABASE_URL: url,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: jwt("anon", ref), SUPABASE_SERVICE_ROLE_KEY: jwt("service_role", ref),
});
const review = { status: "confirmed-development", developmentProjectRef: "developmentfixture", productionProjectRefs: ["productionfixture"], evidence: "Fixture de revue synthétique, sans accès réseau." };
const cloud = (overrides = {}) => buildDevEnvironment({ mode: "cloud", config: config(), review, sessionSecret: "fixture-session", ...overrides });
const localKey = (role) => `fixture.${Buffer.from(JSON.stringify({ role, iss: "supabase-demo" })).toString("base64url")}.fixture`;
const local = (overrides = {}) => buildDevEnvironment({ mode: "local", config: {
  ...config("http://127.0.0.1:54321"), NEXT_PUBLIC_SUPABASE_ANON_KEY: localKey("anon"), SUPABASE_SERVICE_ROLE_KEY: localKey("service_role"),
}, sessionSecret: "fixture-session", ...overrides });

test("Cloud : refuse un projet non confirmé, partagé avec production ou sans preuve", () => {
  for (const invalid of [undefined, { ...review, status: "unverified" }, { ...review, evidence: "" }, { ...review, productionProjectRefs: [] }, { ...review, productionProjectRefs: ["developmentfixture"] }, { ...review, developmentProjectRef: "other" }]) {
    assert.throws(() => cloud({ review: invalid }), /CLOUD BLOQUÉ/);
  }
});

test("cibles PlanetLS : staging seul autorisé et production refusée avant tout lancement", () => {
  const targets = JSON.parse(fs.readFileSync(new URL("../../config/dev-cloud-target.json", import.meta.url), "utf8"));
  assert.equal(targets.developmentProjectRef, "rhvyvpuqnsgrgacbwwqf");
  assert.ok(targets.productionProjectRefs.includes("dyqlixssykeecvtqmcxh"));
  assert.match(targets.evidence, /manuelle/);
  assert.doesNotThrow(() => cloud({ config: config("https://rhvyvpuqnsgrgacbwwqf.supabase.co", "rhvyvpuqnsgrgacbwwqf"), review: targets }));
  assert.throws(() => cloud({ config: config("https://dyqlixssykeecvtqmcxh.supabase.co", "dyqlixssykeecvtqmcxh"), review: targets }), /production explicitement interdit/);
  assert.throws(() => cloud({ config: config("https://rhvyvpuqnsgrgacbwwqf.supabase.co", "dyqlixssykeecvtqmcxh"), review: targets }), /Clés et projet Cloud différents/);
});

test("refuse le mélange des URL, des clés et des rôles", () => {
  for (const mixed of [
    { ...config(), SUPABASE_URL: "http://127.0.0.1:54321" },
    { ...config(), SUPABASE_SERVICE_ROLE_KEY: jwt("service_role", "productionfixture") },
    { ...config(), NEXT_PUBLIC_SUPABASE_ANON_KEY: jwt("service_role") },
    { ...config(), NEXT_PUBLIC_SUPABASE_ANON_KEY: "" },
  ]) assert.throws(() => cloud({ config: mixed }));
  assert.throws(() => local({ config: config() }));
  assert.throws(() => local({ config: config("http://127.0.0.1:54321") }), /clés Cloud/);
  assert.throws(() => cloud({ config: config("http://127.0.0.1:54321") }));
});

test("Cloud : environnement propre ou injecté par une extension, même cible validée sans mutation du parent", () => {
  const inherited = { ...config("https://productionfixture.supabase.co", "productionfixture"), OTHER: "préservé" };
  const before = { ...inherited };
  const env = cloud({ inherited });
  const clean = cloud({ inherited: { OTHER: "préservé" } });
  assert.deepEqual(env, clean);
  assert.deepEqual(inherited, before);
  for (const key of supabaseKeys) assert.equal(env[key], config()[key]);
  assert.deepEqual(inheritedSupabaseOverrides(inherited, env), supabaseKeys);
  assert.deepEqual(inheritedSupabaseOverrides(clean, env), []);
});

test("Windows : supprimer les alias hérités de casse différente avant de fournir les clés canoniques", () => {
  const inherited = { next_public_supabase_url: "https://productionfixture.supabase.co", Supabase_Url: "old",
    Next_Public_Supabase_Anon_Key: "old-public", Supabase_Service_Role_Key: "old-private",
    NextAuth_Secret: "old-session", pls_local_admin_password: "old-local", Path: "preserved-path" };
  const env = cloud({ inherited });
  for (const key of Object.keys(inherited).filter((key) => key !== "Path")) assert.equal(Object.hasOwn(env, key), false);
  assert.equal(env.Path, "preserved-path");
  for (const key of supabaseKeys) assert.equal(env[key], config()[key]);
  assert.equal(env.NEXTAUTH_SECRET, "fixture-session");
  assert.equal(env.PLS_LOCAL_ADMIN_PASSWORD, "");
  assert.deepEqual(inheritedSupabaseOverrides(inherited, env), supabaseKeys);
});

test("LOCAL : les clés Cloud héritées ne remplacent jamais la configuration locale validée", () => {
  const env = local({ inherited: config(), credentials: { PLS_LOCAL_OWNER_EMAIL: "owner@planetls.test" } });
  for (const key of supabaseKeys) assert.equal(env[key], local()[key]);
  assert.equal(env.PLS_LOCAL_OWNER_EMAIL, "owner@planetls.test");
});

test("une configuration sélectionnée invalide ou de production ne se replie jamais sur les variables héritées", () => {
  assert.throws(() => cloud({ config: { ...config(), SUPABASE_SERVICE_ROLE_KEY: "" }, inherited: config() }), /incomplète/);
  assert.throws(() => cloud({ config: config("https://productionfixture.supabase.co", "productionfixture"), inherited: config() }), /production explicitement interdit/);
  assert.throws(() => cloud({ inherited: { node_env: "production" } }), /réservé au développement/);
  assert.throws(() => cloud({ inherited: { vercel: "1" } }), /réservé au développement/);
});

test("Auth, profils, navigateur et Storage reçoivent le même projet ; NextAuth reste loopback", () => {
  const env = cloud({ inherited: { OTHER: "préservé", NEXTAUTH_URL: "https://external.test", AUTH_SECRET: "old" }, port: "3103" });
  assert.equal(env.SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_URL);
  assert.equal(env.NEXTAUTH_URL, "http://127.0.0.1:3103");
  assert.equal(env.AUTH_URL, env.NEXTAUTH_URL);
  assert.equal(env.NEXT_PUBLIC_SITE_URL, env.NEXTAUTH_URL);
  assert.equal(env.OTHER, "préservé");
  assert.equal(env.AUTH_SECRET, "fixture-session");
  assert.equal(env.NEXTAUTH_SECRET, env.AUTH_SECRET);
  assert.notEqual(env.NEXT_DIST_DIR, local().NEXT_DIST_DIR);
});

test("Cloud : neutralise la connexion rapide et tous les identifiants locaux hérités", () => {
  const env = cloud({ inherited: { WORKSPACE_QUICK_LOGIN_ENABLED: "true", PLS_LOCAL_ADMIN_PASSWORD: "fixture-local", WORKSPACE_PASSWORD: "fixture-local" } });
  assert.equal(env.WORKSPACE_QUICK_LOGIN_ENABLED, "false");
  assert.equal(env.PLS_LOCAL_ADMIN_PASSWORD, "");
  assert.equal(env.WORKSPACE_PASSWORD, "");
  assert.equal(local({ credentials: { PLS_LOCAL_OWNER_EMAIL: "owner@planetls.test" } }).PLS_LOCAL_OWNER_EMAIL, "owner@planetls.test");
});

test("Le pilote MFA staging requiert les deux options du fichier Cloud validé", () => {
  const mfa = { PLANETLS_ADMIN_MFA: "staging-pilot", PLANETLS_ADMIN_MFA_REQUIRED: "true" };
  const inherited = { ...mfa, planetls_staging_mfa_approved: "true" };
  assert.equal(cloud({ inherited }).PLANETLS_STAGING_MFA_APPROVED, "false");
  assert.equal(local({ credentials: mfa, inherited }).PLANETLS_STAGING_MFA_APPROVED, "false");
  assert.equal(cloud({ credentials: { PLANETLS_ADMIN_MFA: "staging-pilot" } }).PLANETLS_STAGING_MFA_APPROVED, "false");
  const env = cloud({ credentials: { ...mfa, WORKSPACE_QUICK_LOGIN_ENABLED: "true" }, inherited });
  assert.equal(env.PLANETLS_STAGING_MFA_APPROVED, "true");
  assert.equal(env.PLANETLS_ADMIN_MFA, mfa.PLANETLS_ADMIN_MFA);
  assert.equal(env.PLANETLS_ADMIN_MFA_REQUIRED, "true");
  assert.equal(env.WORKSPACE_QUICK_LOGIN_ENABLED, "true");
  assert.equal(Object.hasOwn(env, "planetls_staging_mfa_approved"), false);
});

test("lanceurs refusés en production, sur Vercel et pour un port invalide", () => {
  assert.throws(() => local({ inherited: { NODE_ENV: "production" } }));
  assert.throws(() => cloud({ inherited: { VERCEL: "1" } }));
  assert.throws(() => local({ port: "3000 --hostname 0.0.0.0" }));
});

test("fichiers : doublons et encodage invalide refusés sans modifier la source", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "planetls-dev-config-"));
  const file = path.join(dir, "fixture.env");
  for (const input of [Buffer.from("KEY=1\nKEY=2\n"), Buffer.from([239, 187, 191, 65]), Buffer.from([255])]) {
    fs.writeFileSync(file, input);
    assert.throws(() => readEnvFile(file));
    assert.deepEqual(fs.readFileSync(file), input);
  }
  fs.writeFileSync(file, 'OTHER="été"\n');
  assert.equal(readEnvFile(file).OTHER, "été");
  fs.unlinkSync(file);
  fs.rmdirSync(dir);
});

test("staging explicite : secrets distincts et aucune reprise locale", () => {
 const credentials={WORKSPACE_QUICK_LOGIN_ENABLED:"true",PLS_STAGING_OWNER_EMAIL:"owner@example.test",PLS_STAGING_OWNER_PASSWORD:"fixture-staging",PLS_LOCAL_OWNER_PASSWORD:"fixture-local"};
 const env=cloud({credentials,inherited:{PLS_STAGING_OWNER_PASSWORD:"inherited-secret"}});
 assert.equal(env.WORKSPACE_QUICK_LOGIN_ENABLED,"true");
 assert.equal(env.PLS_STAGING_OWNER_PASSWORD,credentials.PLS_STAGING_OWNER_PASSWORD);
 assert.equal(env.PLS_LOCAL_OWNER_PASSWORD,"");
 assert.equal(local({credentials}).PLS_STAGING_OWNER_PASSWORD,"");
});
