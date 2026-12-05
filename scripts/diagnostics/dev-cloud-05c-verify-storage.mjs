// Offline check for the owner terminal. No credentials, network, ACL changes or writes.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';

function requireRegular(file) {
  const info = fs.lstatSync(file);
  if (!info.isFile() || info.isSymbolicLink() || info.nlink !== 1) throw Error('Fichier non conforme.');
  return info;
}

export async function verifyStorage(folder) {
  if (!path.isAbsolute(folder)) throw Error('Dossier absolu requis.');
  const info = fs.lstatSync(folder);
  if (!info.isDirectory() || info.isSymbolicLink()) throw Error('Dossier non conforme.');
  const base = fs.realpathSync(folder);
  const manifestPath = path.join(base, 'manifest.json');
  if (requireRegular(manifestPath).size > 32 * 1024 * 1024) throw Error('Manifeste trop volumineux.');
  const bytes = fs.readFileSync(manifestPath);
  const manifest = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  if (manifest.projectRef !== 'rhvyvpuqnsgrgacbwwqf' || manifest.complete !== true ||
      !Array.isArray(manifest.buckets) || !Array.isArray(manifest.objects) || manifest.error ||
      !Number.isFinite(Date.parse(manifest.startedAt)) || !Number.isFinite(Date.parse(manifest.finishedAt)) ||
      Date.parse(manifest.startedAt) > Date.parse(manifest.finishedAt)) throw Error('Manifeste incomplet.');
  const buckets = new Set();
  for (const bucket of manifest.buckets) {
    if (typeof bucket.id !== 'string' || !bucket.id || buckets.has(bucket.id)) throw Error('Buckets incohérents.');
    buckets.add(bucket.id);
  }
  const objectsDir = path.join(base, 'objects');
  const objectInfo = fs.lstatSync(objectsDir);
  if (!objectInfo.isDirectory() || objectInfo.isSymbolicLink()) throw Error('Dossier objets non conforme.');
  const seen = new Set();
  let totalBytes = 0;
  for (const object of manifest.objects) {
    if (!object || !buckets.has(object.bucket) || typeof object.key !== 'string' || !object.key ||
        !Number.isSafeInteger(object.bytes) || object.bytes < 0 || !/^[a-f0-9]{64}$/i.test(object.sha256)) throw Error('Objet invalide.');
    const identity = createHash('sha256').update(`${object.bucket}\0${object.key}`).digest('hex');
    if (object.local !== `objects/${identity}` || seen.has(identity)) throw Error('Chemin ou doublon invalide.');
    seen.add(identity);
    const file = path.join(objectsDir, identity);
    if (requireRegular(file).size !== object.bytes || path.dirname(fs.realpathSync(file)) !== fs.realpathSync(objectsDir)) throw Error('Taille ou chemin incorrect.');
    const hash = createHash('sha256');
    for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
    if (hash.digest('hex') !== object.sha256.toLowerCase()) throw Error('Empreinte incorrecte.');
    totalBytes += object.bytes;
    if (!Number.isSafeInteger(totalBytes)) throw Error('Taille totale hors limite.');
  }
  const actual = fs.readdirSync(objectsDir);
  if (actual.length !== seen.size || actual.some(name => !seen.has(name))) throw Error('Fichiers non référencés.');
  return { storageIntegrity: 'PASS', buckets: buckets.size, files: seen.size, bytes: totalBytes,
    manifestSha256: createHash('sha256').update(bytes).digest('hex'),
    startedAt: manifest.startedAt, finishedAt: manifest.finishedAt,
    databaseSnapshotConsistencyVerified: false, restoreVerified: false };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (process.argv.length !== 3) throw Error('Usage invalide.');
    console.log(JSON.stringify(await verifyStorage(process.argv[2])));
  } catch {
    // Never print private object keys, filesystem errors or manifest contents.
    console.error('Contrôle Storage NON VALIDÉ ; vérifier localement accès, manifeste et fichiers. Aucune permission modifiée.');
    process.exitCode = 1;
  }
}
