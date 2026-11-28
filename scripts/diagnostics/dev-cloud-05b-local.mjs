// Qualification synthétique uniquement : aucune configuration Cloud n'est chargée.
import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync, mkdirSync, writeFileSync } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const root = fileURLToPath(new URL('../../', import.meta.url));
const out = path.join(root, 'test-results/dev-cloud-05b');
const endpoint = 'npipe:////./pipe/dockerDesktopLinuxEngine';
const image = 'sha256:b3bfedb107413abb3b8cb0d0874b0414a1dceb3d55bc0c778de6ad22d1f7dc86';
const runId = randomUUID();
const name = `planetls-05b-${runId}`;
const fresh = process.argv.includes('--fresh');
const report = { runId, scenario: fresh ? 'fresh' : 'existing', synthetic: true, stagingProof: false, steps: [], success: false };
mkdirSync(out, { recursive: true });
const save = () => writeFileSync(path.join(out, `qualification-${report.scenario}.json`), JSON.stringify(report, null, 2));
function docker(args, input) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => /^(PATH|SystemRoot|WINDIR|TEMP|TMP|USERPROFILE|PROGRAMDATA|COMSPEC|PATHEXT)$/i.test(k)));
  const r = spawnSync('docker', ['--host', endpoint, ...args], { env, input, encoding: 'utf8', timeout: 30000, maxBuffer: 32 * 1024 * 1024 });
  if (r.error || r.status !== 0) throw new Error((r.error?.message || r.stderr || r.stdout).slice(-5000));
  return r.stdout;
}
function owned() {
  const c = JSON.parse(docker(['inspect', name]))[0];
  if (c.Name !== `/${name}` || c.Image !== image || c.Config.Labels?.['planetls.qualification'] !== runId || c.HostConfig.NetworkMode !== 'none' || Object.keys(c.HostConfig.PortBindings || {}).length) throw Error('Cible Docker refusée');
}
function sql(s, db = 'postgres') {
  owned();
  return docker(['exec', '-i', name, 'psql', '-h', '/tmp', '-X', '-qAt', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', db], s);
}
function step(label, fn) { fn(); report.steps.push(label); save(); console.log(label); }
const migrations = readdirSync(path.join(root, 'supabase/migrations')).filter(f => /^\d{14}.*\.sql$/.test(f)).sort();
const files = migrations.map(f => ({ file: f, sql: readFileSync(path.join(root, 'supabase/migrations', f), 'utf8') }));
report.sources = files.map(f => ({ file: f.file, sha256: createHash('sha256').update(f.sql).digest('hex') }));
if (files.length !== 75) throw Error('Inventaire différent des 75 migrations : revoir le plan');
if (!process.argv.includes('--execute')) { save(); console.log('Plan seulement. --execute crée uniquement un conteneur isolé sans réseau.'); process.exit(0); }
let created = false;
try {
  save();
  const i = JSON.parse(docker(['image', 'inspect', image]))[0];
  if (i.Id !== image || i.Os !== 'linux' || Object.keys(i.Config.Volumes || {}).length) throw Error('Image refusée');
  docker(['run', '-d', '--pull=never', '--name', name, '--label', `planetls.qualification=${runId}`, '--network', 'none', '--read-only', '--user', 'postgres', '--cap-drop=ALL', '--security-opt=no-new-privileges', '--memory=1g', '--cpus=2', '--pids-limit=128', '--tmpfs', '/tmp:rw,nosuid,size=768m,mode=1777', '--entrypoint', '/bin/sh', image, '-c', 'PG_BIN=$(pg_config --bindir); "$PG_BIN/initdb" -D /tmp/pgdata -U postgres --auth-local=trust --auth-host=reject >/tmp/init.log && exec "$PG_BIN/postgres" -D /tmp/pgdata -c listen_addresses= -c unix_socket_directories=/tmp -c statement_timeout=15000 -c lock_timeout=3000']);
  created = true;
  for (let n = 0; n < 25; n++) { try { sql('SELECT 1;'); break; } catch (e) { if (n === 24) throw e; await new Promise(r => setTimeout(r, 400)); } }
  step('PostgreSQL 17.6 isolé sans réseau', () => { if (sql('SHOW server_version;').trim() !== '17.6') throw Error('Version différente'); });
  step('Fondation synthétique', () => sql(readFileSync(path.join(root, 'scripts/sec-auth-c1/foundation.sql'), 'utf8')));
  for (const f of files.slice(0, 59)) step(`Socle ${f.file}`, () => sql(f.sql));
  const inspection = files[59];
  step('Inspection : archive et canonique identiques', () => {
    if (!readFileSync(path.join(root, 'database/migrations/20260312_checkout_inspections_disputes_core.sql')).equals(readFileSync(path.join(root, 'supabase/migrations', inspection.file)))) throw Error('Sources différentes');
    sql(inspection.sql);
  });
  const fixture = "INSERT INTO profiles(id,role,category,status,email) VALUES ('00000000-0000-4000-8000-000000000001','owner','proprietaire','active','owner@fixture.invalid'),('00000000-0000-4000-8000-000000000002','provider','artisan','active','provider@fixture.invalid');";
  step('ACL signalées : reproduction synthétique explicite', () => sql("GRANT SELECT,INSERT,UPDATE,DELETE,TRUNCATE ON profiles TO anon,authenticated; ALTER TABLE profiles ENABLE ROW LEVEL SECURITY; SELECT harness.assert_true(has_table_privilege('authenticated','profiles','TRUNCATE'),'baseline truncate');"));
  if (!fresh) step('Base existante : deux profils et un logement fictifs', () => sql(fixture + "INSERT INTO housing(nom_logement,proprietaire) VALUES ('Fixture locale', '{\"id\":\"00000000-0000-4000-8000-000000000001\"}');"));
  const snapshot = sql('SELECT jsonb_agg(to_jsonb(p) ORDER BY id) FROM profiles p;').trim();
  const housingSnapshot = sql('SELECT jsonb_agg(to_jsonb(h) ORDER BY id) FROM housing h;');
  const targetVersions = ['20260922120000','20261005143000','20261016100000','20260920120000','20260920130000','20260920140000','20260921120000','20260921130000'];
  step('Retour arrière transactionnel service_mode', () => sql(`BEGIN; ${files.find(f => f.file.startsWith(targetVersions[0])).sql} ROLLBACK; SELECT harness.assert_true(NOT EXISTS(SELECT FROM information_schema.columns WHERE table_schema='public' AND table_name='profiles' AND column_name='service_mode'),'rollback');`));
  for (const v of targetVersions) { const f = files.find(f => f.file.startsWith(v)); step(`Lot minimal ${f.file}`, () => sql(f.sql)); }
  step('Conservation des attributs existants', () => {
    const after = sql("SELECT jsonb_agg(to_jsonb(p)-'service_mode'-'latitude'-'longitude'-'geocoded_at' ORDER BY id) FROM profiles p;").trim();
    if (after !== snapshot) throw Error('Profils modifiés');
    if (housingSnapshot !== sql('SELECT jsonb_agg(to_jsonb(h) ORDER BY id) FROM housing h;')) throw Error('Logement modifié');
  });
  if (fresh) step('Base fraîche : insertion des profils après migrations', () => sql(fixture));
  for (const v of targetVersions.slice(0, 2)) step(`Idempotence ${v}`, () => sql(files.find(f => f.file.startsWith(v)).sql));
  step('Isolation et privilèges profiles', () => sql("BEGIN; SET LOCAL ROLE authenticated; SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true); SELECT harness.assert_true((SELECT count(*)=1 FROM profiles),'isolation'); SELECT harness.assert_true(NOT has_table_privilege(current_user,'profiles','TRUNCATE'),'truncate'); SELECT harness.expect_error($q$UPDATE profiles SET role='admin' WHERE id='00000000-0000-4000-8000-000000000001'$q$,'42501'); ROLLBACK;"));
  step('Contraintes géographiques et service_mode', () => sql("SELECT harness.expect_error($q$UPDATE profiles SET latitude=91$q$,'23514'); SELECT harness.expect_error($q$UPDATE profiles SET longitude=181$q$,'23514'); SELECT harness.expect_error($q$UPDATE profiles SET service_mode='invalide'$q$,'23514');"));
  step('RPC signatures réservées au serveur', () => sql("SELECT harness.assert_true(NOT has_function_privilege('authenticated','public.sign_collaboration_contract_version(uuid,uuid,uuid,integer)','EXECUTE'),'client RPC'); SELECT harness.assert_true(has_function_privilege('service_role','public.sign_collaboration_contract_version(uuid,uuid,uuid,integer)','EXECUTE'),'server RPC'); SELECT harness.assert_true(NOT has_function_privilege('anon','public.activate_due_signed_collaborations()','EXECUTE'),'anon RPC');"));
  step('Sauvegarde et restauration synthétiques', () => {
    owned(); const dump = docker(['exec', name, 'pg_dump', '-h', '/tmp', '-U', 'postgres', '--format=p', 'postgres']);
    writeFileSync(path.join(out, 'synthetic-only.sql'), dump);
    sql('CREATE DATABASE qualification_restore;'); sql(dump, 'qualification_restore');
    if (sql('SELECT jsonb_agg(to_jsonb(p) ORDER BY id) FROM profiles p;', 'qualification_restore') !== sql('SELECT jsonb_agg(to_jsonb(p) ORDER BY id) FROM profiles p;')) throw Error('Restauration différente');
    sql("SELECT harness.assert_true(NOT has_table_privilege('authenticated','profiles','TRUNCATE'),'restore ACL');", 'qualification_restore');
  });
  report.success = true;
} catch (e) { report.error = e.message; process.exitCode = 1; console.error(e.message); }
finally { if (created) { try { owned(); docker(['rm', '-f', name]); report.cleaned = true; } catch (e) { report.cleanupError = e.message; process.exitCode = 1; } } save(); }
