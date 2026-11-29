// Isolated PostgreSQL 17.6; no network, no real accounts, no Cloud credentials.
import fs from "node:fs";
import { spawnSync } from "node:child_process";
import { randomUUID, createHash } from "node:crypto";

const endpoint = "npipe:////./pipe/dockerDesktopLinuxEngine";
const image = "sha256:b3bfedb107413abb3b8cb0d0874b0414a1dceb3d55bc0c778de6ad22d1f7dc86";
const migrationFile = "supabase/migrations/20261129120000_profiles_authenticated_self_read.sql";
const migration = fs.readFileSync(migrationFile, "utf8");
const baselineFile = fs.existsSync(".next-dev-cloud/p2-08f/catalog-before-apply.json")
  ? ".next-dev-cloud/p2-08f/catalog-before-apply.json" : ".next-dev-cloud/p2-08f/catalog.json";
const catalogueResult = JSON.parse(fs.readFileSync(baselineFile, "utf8"));
const catalog = (Array.isArray(catalogueResult) ? catalogueResult[0] : catalogueResult).inspection;
if (!catalog.rls || catalog.policies.length || catalog.triggers.length || !catalog.authenticated_select ||
    catalog.columns.some((column) => column.acl)) throw Error("Catalogue différent du cas qualifié : revoir le harnais.");
const quote = (name) => '"' + name.replaceAll('"', '""') + '"';
const schema = `CREATE TABLE public.profiles (${catalog.columns.map((column) =>
  `${quote(column.name)} ${column.type}${column.default ? ` DEFAULT ${column.default}` : ""}${column.not_null ? " NOT NULL" : ""}`)
  .concat(catalog.constraints.map((constraint) => `CONSTRAINT ${quote(constraint.name)} ${constraint.definition}`)).join(",\n")});
  GRANT ALL ON public.profiles TO anon, authenticated, service_role;
  ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;`;
const fixture = "INSERT INTO profiles(id,email,role,category,status,onboarding_complete) VALUES " +
  [["owner", "proprietaire"], ["provider", "artisan"], ["owner", "proprietaire"], ["concierge", "concierge"], ["provider", "artisan"], ["admin", "admin"]]
    .map(([role, category], i) => `('00000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}','fixture${i}@example.test','${role}','${category}','active',true)`).join(",") + ";";
const report = { migration: migrationFile, sha256: createHash("sha256").update(migration).digest("hex"),
  syntheticData: true, schemaFromStagingCatalog: true, fullStagingRestore: false, scenarios: [] };
fs.mkdirSync(".next-dev-cloud/p2-08f", { recursive: true });
function docker(args, input) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => /^(PATH|SystemRoot|WINDIR|TEMP|TMP|USERPROFILE|PROGRAMDATA|COMSPEC|PATHEXT)$/i.test(key)));
  const result = spawnSync("docker", ["--host", endpoint, ...args], { env, input, encoding: "utf8", timeout: 30000, maxBuffer: 8 * 1024 * 1024 });
  if (result.error || result.status !== 0) throw Error((result.stderr || result.error?.message || "Docker failed").slice(-2000));
  return result.stdout;
}
for (const scenario of ["fresh", "existing-representative"]) {
  const run = randomUUID();
  const name = `planetls-p208f-${run}`;
  const outcome = { scenario, steps: [], passed: false };
  report.scenarios.push(outcome);
  let created = false;
  function owned() {
    const current = JSON.parse(docker(["inspect", name]))[0];
    if (current.Name !== `/${name}` || current.Image !== image || current.Config.Labels?.["planetls.p208f"] !== run ||
        current.HostConfig.NetworkMode !== "none" || Object.keys(current.HostConfig.PortBindings || {}).length) throw Error("Conteneur non reconnu.");
  }
  function sql(text) {
    owned();
    return docker(["exec", "-i", name, "psql", "-h", "/tmp", "-X", "-qAt", "-v", "ON_ERROR_STOP=1", "-U", "postgres", "-d", "postgres"], text);
  }
  function step(label, fn) { fn(); outcome.steps.push(label); console.log(`${scenario}: ${label}`); }
  const ownQuery = (index, query) => `BEGIN; SET LOCAL ROLE authenticated; SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-${String(index).padStart(12, "0")}',true); ${query} ROLLBACK;`;
  try {
    const pinned = JSON.parse(docker(["image", "inspect", image]))[0];
    if (pinned.Id !== image || pinned.Os !== "linux" || Object.keys(pinned.Config.Volumes || {}).length) throw Error("Image non qualifiée.");
    docker(["run", "-d", "--pull=never", "--name", name, "--label", `planetls.p208f=${run}`, "--network", "none", "--read-only", "--user", "postgres", "--cap-drop=ALL", "--security-opt=no-new-privileges", "--memory=1g", "--cpus=2", "--pids-limit=128", "--tmpfs", "/tmp:rw,nosuid,size=768m,mode=1777", "--entrypoint", "/bin/sh", image, "-c", 'PG_BIN=$(pg_config --bindir); "$PG_BIN/initdb" -D /tmp/pgdata -U postgres --auth-local=trust --auth-host=reject >/tmp/init.log && exec "$PG_BIN/postgres" -D /tmp/pgdata -c listen_addresses= -c unix_socket_directories=/tmp -c statement_timeout=15000 -c lock_timeout=3000']);
    created = true;
    for (let attempt = 0; ; attempt++) {
      try { sql("SELECT 1;"); break; } catch (error) {
        if (attempt === 30) throw error;
        await new Promise((resolve) => setTimeout(resolve, 400));
      }
    }
    step("schéma profiles du catalogue staging, sans données réelles", () => {
      sql(fs.readFileSync("scripts/sec-auth-c1/foundation.sql", "utf8"));
      sql(catalog.auth_uid_definition);
      sql(schema);
    });
    if (scenario !== "fresh") step("six profils synthétiques présents avant migration", () => sql(fixture));
    step("blocage initial reproduit", () => sql(ownQuery(3, "SELECT harness.assert_true((SELECT count(*)=0 FROM profiles),'baseline deny');")));
    const before = sql("SELECT jsonb_agg(to_jsonb(p) ORDER BY id) FROM profiles p;");
    const acl = sql("SELECT relacl::text FROM pg_class WHERE oid='profiles'::regclass;");
    step("migration et idempotence", () => { sql(migration); sql(migration); });
    step("données et privilèges existants inchangés", () => {
      if (before !== sql("SELECT jsonb_agg(to_jsonb(p) ORDER BY id) FROM profiles p;") ||
          acl !== sql("SELECT relacl::text FROM pg_class WHERE oid='profiles'::regclass;")) throw Error("État modifié hors politique.");
    });
    if (scenario === "fresh") step("six profils insérés après migration", () => sql(fixture));
    step("six identités : propre profil autorisé, cinq tiers refusés", () => {
      for (let i = 1; i <= 6; i++) sql(ownQuery(i, `SELECT harness.assert_true((SELECT count(*)=1 AND bool_and(id=auth.uid()) FROM profiles),'own only');`));
    });
    step("anonyme, JWT absent, usurpation de rôle et élévation refusés", () => {
      sql("BEGIN; SET LOCAL ROLE anon; SELECT harness.assert_true((SELECT count(*)=0 FROM profiles),'anon'); ROLLBACK;");
      sql("BEGIN; SET LOCAL ROLE authenticated; SELECT harness.assert_true((SELECT count(*)=0 FROM profiles),'no uid'); ROLLBACK;");
      sql(ownQuery(3, "SELECT set_config('request.jwt.claims','{\"role\":\"service_role\"}',true); SELECT harness.assert_true((SELECT count(*)=1 FROM profiles),'forged claim'); WITH changed AS (UPDATE profiles SET role='admin' WHERE id=auth.uid() RETURNING id) SELECT harness.assert_true((SELECT count(*)=0 FROM changed),'no write policy');"));
    });
    step("parcours serveur préservé", () => sql("BEGIN; SET LOCAL ROLE service_role; SELECT harness.assert_true((SELECT count(*)=6 FROM profiles),'server'); ROLLBACK;"));
    step("rollback fermé puis réapplication", () => {
      sql(fs.readFileSync("scripts/p2-08f/rollback.sql", "utf8"));
      sql(ownQuery(3, "SELECT harness.assert_true((SELECT count(*)=0 FROM profiles),'rollback deny');"));
      sql(migration);
    });
    step("compatible avec la politique propre profil de la migration SEC-005", () => {
      sql("CREATE POLICY profiles_sec005_select_own ON profiles FOR SELECT TO authenticated USING(id=auth.uid());");
      sql(migration);
      sql(ownQuery(3, "SELECT harness.assert_true((SELECT count(*)=1 FROM profiles),'SEC005 coexistence');"));
      sql("DROP POLICY profiles_sec005_select_own ON profiles;");
    });
    step("politique homonyme inattendue refusée sans écrasement", () => {
      sql(fs.readFileSync("scripts/p2-08f/rollback.sql", "utf8"));
      sql("CREATE POLICY p208f_profiles_select_own ON profiles FOR SELECT TO authenticated USING(true);");
      let refused = false;
      try { sql(migration); } catch { refused = true; }
      if (!refused) throw Error("Politique contradictoire acceptée.");
      sql("DROP POLICY p208f_profiles_select_own ON profiles;");
      sql(migration);
    });
    outcome.passed = true;
  } finally {
    if (created) { owned(); docker(["rm", "-f", name]); outcome.cleaned = true; }
    fs.writeFileSync(".next-dev-cloud/p2-08f/local-validation.json", JSON.stringify(report, null, 2) + "\n");
  }
}
console.log("Migration qualifiée sur base fraîche et schéma staging représentatif à données synthétiques. Aucune application distante.");
