// Read-only RLS verification on the three explicitly authorized test rows.
import fs from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { readEnvFile, validateSupabase } from "../dev-environment.mjs";
const target = "https://rhvyvpuqnsgrgacbwwqf.supabase.co";
const config = readEnvFile(".env.cloud.local");
validateSupabase(config, "cloud", JSON.parse(fs.readFileSync("config/dev-cloud-target.json", "utf8")));
if (config.SUPABASE_URL !== target) throw Error("Wrong staging target.");
const fixtures = JSON.parse(fs.readFileSync(".next-dev-cloud/artisan-01/fixtures.json", "utf8"));
if (!fixtures.staging || fixtures.fixtures.length !== 3) throw Error("Authorized fixture manifest missing.");
const ids = fixtures.fixtures.map((row) => row.id);
const client = () => createClient(target, config.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
  global: { fetch: (url, options) => {
    if (new URL(url).origin !== target) throw Error("Request outside staging refused.");
    return fetch(url, { ...options, redirect: "error" });
  } },
});
const results = [];
for (const role of ["anonymous", "provider", "owner", "concierge"]) {
  const db = client();
  try {
    if (role !== "anonymous") {
      const prefix = `PLS_STAGING_${role.toUpperCase()}`;
      if (config[`${prefix}_EMAIL`] !== `planetls-staging-test-${role}@planetls.test`) throw Error("Not a permanent test identity.");
      const login = await db.auth.signInWithPassword({ email: config[`${prefix}_EMAIL`], password: config[`${prefix}_PASSWORD`] });
      if (login.error || login.data.user?.app_metadata?.planetls_staging_test !== true) throw Error("Test authentication refused.");
    }
    const response = await db.from("provider_interventions").select("id,provider_profile_id").in("id", ids);
    const count = response.data?.length ?? 0;
    const allowed = role === "provider" ? !response.error && count === 3 : count === 0;
    results.push({ role, visibleTestRows: count, expectedAccessVerified: allowed, sqlError: response.error?.code ?? null });
    console.log(`${role}: ${count} authorized test rows visible; expected access ${allowed ? "verified" : "FAILED"}.`);
  } finally { if (role !== "anonymous") await db.auth.signOut(); }
}
fs.writeFileSync(".next-dev-cloud/artisan-01/access.json", JSON.stringify({ target: "staging", real: true, results, secondProviderTested: false }, null, 2) + "\n");
if (results.some((result) => !result.expectedAccessVerified)) process.exitCode = 1;
