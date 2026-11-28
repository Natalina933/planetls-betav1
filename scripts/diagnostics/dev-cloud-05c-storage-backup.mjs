// Sauvegarde privée des buckets et fichiers staging ; aucune opération de mutation.
import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readEnvFile, validateSupabase } from '../dev-environment.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const staging = 'rhvyvpuqnsgrgacbwwqf';
const output = process.argv[2];
if (!output || !path.isAbsolute(output)) throw Error('Dossier privé absolu requis, hors dépôt.');
const destination = fs.realpathSync(output);
const repo = fs.realpathSync(root);
if (destination.toLowerCase() === repo.toLowerCase() || destination.toLowerCase().startsWith(repo.toLowerCase() + path.sep)) throw Error('Sauvegarde dans le dépôt interdite.');
if (process.env.NODE_ENV === 'production' || process.env.VERCEL) throw Error('Usage réservé au poste de développement.');
const config = readEnvFile(path.join(root, '.env.cloud.local'));
const review = JSON.parse(fs.readFileSync(path.join(root, 'config/dev-cloud-target.json'), 'utf8'));
validateSupabase(config, 'cloud', review);
if (config.SUPABASE_URL !== `https://${staging}.supabase.co`) throw Error('Seul staging est autorisé.');
execFileSync('git', ['check-ignore', '--quiet', '.env.cloud.local'], { cwd: root, stdio: 'ignore', windowsHide: true });
const folder = path.join(destination, `storage-${new Date().toISOString().replace(/[:.]/g, '-')}-${randomUUID()}`);
fs.mkdirSync(folder, { mode: 0o700 });
fs.mkdirSync(path.join(folder, 'objects'), { mode: 0o700 });
const manifest = { projectRef: staging, startedAt: new Date().toISOString(), complete: false, databaseBackupIncluded: false, platformSettingsIncluded: false, buckets: [], objects: [] };
function save() { fs.writeFileSync(path.join(folder, 'manifest.json'), JSON.stringify(manifest, null, 2), { mode: 0o600 }); }
async function request(route, options = {}) {
  const method = options.method || 'GET';
  if (!(method === 'GET' && (route === '/bucket' || route.startsWith('/object/authenticated/'))) && !(method === 'POST' && route.startsWith('/object/list/'))) throw Error('Opération Storage refusée.');
  const response = await fetch(`${config.SUPABASE_URL}/storage/v1${route}`, { ...options, method, redirect: 'error', signal: AbortSignal.timeout(30000), headers: { apikey: config.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${config.SUPABASE_SERVICE_ROLE_KEY}`, ...(method === 'POST' ? { 'Content-Type': 'application/json' } : {}) } });
  if (!response.ok) throw Error(`Lecture Storage refusée : HTTP ${response.status}`);
  return response;
}
try {
  save();
  const buckets = await (await request('/bucket')).json();
  if (!Array.isArray(buckets)) throw Error('Réponse buckets inattendue.');
  manifest.buckets = buckets;
  const seen = new Set();
  async function visit(bucket, prefix, depth = 0) {
    if (depth > 64) throw Error('Profondeur Storage excessive.');
    const visitKey = `${bucket}\0${prefix}`;
    if (seen.has(visitKey)) throw Error('Chemin Storage répété.');
    seen.add(visitKey);
    for (let offset = 0; ; offset += 100) {
      const items = await (await request(`/object/list/${encodeURIComponent(bucket)}`, { method: 'POST', body: JSON.stringify({ prefix, limit: 100, offset, sortBy: { column: 'name', order: 'asc' } }) })).json();
      if (!Array.isArray(items)) throw Error('Réponse objets inattendue.');
      for (const item of items) {
        if (typeof item.name !== 'string' || !item.name) throw Error('Nom objet inattendu.');
        const key = prefix ? `${prefix}/${item.name}` : item.name;
        if (!item.id && !item.metadata) { await visit(bucket, key, depth + 1); continue; }
        const response = await request(`/object/authenticated/${encodeURIComponent(bucket)}/${key.split('/').map(encodeURIComponent).join('/')}`);
        const bytes = Buffer.from(await response.arrayBuffer());
        const local = createHash('sha256').update(`${bucket}\0${key}`).digest('hex');
        fs.writeFileSync(path.join(folder, 'objects', local), bytes, { flag: 'wx', mode: 0o600 });
        manifest.objects.push({ bucket, key, metadata: item, local: `objects/${local}`, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') });
        save();
      }
      if (items.length < 100) break;
    }
  }
  for (const bucket of buckets) await visit(bucket.id, '');
  manifest.complete = true;
  manifest.finishedAt = new Date().toISOString();
  save();
  console.log(JSON.stringify({ projectRef: staging, storageBackupComplete: true, buckets: buckets.length, files: manifest.objects.length, location: folder, consistentDatabaseSnapshot: false }));
} catch {
  manifest.error = 'Sauvegarde Storage incomplète ; conserver les fichiers privés pour diagnostic.';
  save();
  console.error(manifest.error);
  process.exitCode = 1;
}
