import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { X509Certificate, createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import net from 'node:net';
import tls from 'node:tls';

export const dockerEndpoint = 'npipe:////./pipe/dockerDesktopLinuxEngine';
export const image = 'sha256:b3bfedb107413abb3b8cb0d0874b0414a1dceb3d55bc0c778de6ad22d1f7dc86';
const allowedHosts = new Set(['aws-1-eu-west-3.pooler.supabase.com', 'db.rhvyvpuqnsgrgacbwwqf.supabase.co']);

export function inspectCa(caPath, now = Date.now()) {
  if (!path.isAbsolute(caPath)) throw Error('Chemin CA absolu requis.');
  const info = fs.lstatSync(caPath);
  if (!info.isFile() || info.isSymbolicLink() || info.size > 65536) throw Error('Fichier CA non conforme.');
  const pem = fs.readFileSync(caPath);
  const text = pem.toString('ascii');
  if ((text.match(/-----BEGIN CERTIFICATE-----/g) || []).length !== 1 || /PRIVATE KEY/.test(text)) throw Error('Un seul certificat public PEM est attendu.');
  const cert = new X509Certificate(pem);
  if (!cert.ca || cert.subject !== cert.issuer || !cert.verify(cert.publicKey)) throw Error('Autorité racine autosignée invalide.');
  if (now < Date.parse(cert.validFrom) || now >= Date.parse(cert.validTo)) throw Error('Certificat CA expiré ou pas encore valide.');
  return { caValid: true, subject: cert.subject, validFrom: cert.validFrom, validTo: cert.validTo, fingerprint256: cert.fingerprint256, fileSha256: createHash('sha256').update(pem).digest('hex') };
}

export function tlsArguments(caPath, host) {
  if (!allowedHosts.has(host)) throw Error('Hôte TLS hors cible staging confirmée.');
  if (!path.isAbsolute(caPath) || /[\r\n,]/.test(caPath)) throw Error('Chemin de montage CA non pris en charge.');
  return ['--host', dockerEndpoint, 'run', '--rm', '--pull=never', '--network', 'none', '--read-only', '--user', 'postgres', '--cap-drop=ALL', '--security-opt=no-new-privileges', '--memory=256m', '--pids-limit=64', '--mount', `type=bind,source=${caPath},target=/run/planetls-ca.crt,readonly`, '--entrypoint', '/bin/sh', image, '-c', 'test -r /run/planetls-ca.crt'];
}

export function verifyPeer(caPath, host) {
  if (!allowedHosts.has(host)) throw Error('Hôte TLS hors cible staging confirmée.');
  const ca = fs.readFileSync(caPath);
  return new Promise((resolve, reject) => {
    let secure;
    let settled = false;
    const socket = net.createConnection({ host, port: 5432 });
    const finish = (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      secure?.destroy(); socket.destroy();
      if (error) reject(error);
      else resolve({ tlsVerified: true, host, authenticationAttempted: false });
    };
    const timer = setTimeout(() => finish(Error('Délai TLS dépassé.')), 20000);
    socket.once('error', finish);
    socket.once('connect', () => socket.write(Buffer.from('0000000804d2162f', 'hex')));
    socket.once('data', (response) => {
      if (response.length !== 1 || response[0] !== 0x53) { finish(Error('Négociation TLS PostgreSQL refusée.')); return; }
      secure = tls.connect({ socket, servername: host, ca, rejectUnauthorized: true, minVersion: 'TLSv1.2', checkServerIdentity: tls.checkServerIdentity }, () => {
        if (!secure.authorized) finish(Error('Identité TLS non validée.'));
        else finish();
      });
      secure.once('error', finish);
    });
  });
}

function docker(args) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => /^(PATH|SystemRoot|WINDIR|TEMP|TMP|USERPROFILE|PROGRAMDATA|COMSPEC|PATHEXT)$/i.test(k)));
  return spawnSync('docker', args, { encoding: 'utf8', input: '', timeout: 25000, maxBuffer: 1024 * 1024, env, windowsHide: true });
}

export function cleanFailedPgpass(root, assertIdle) {
  const rootInfo = fs.lstatSync(root);
  if (!rootInfo.isDirectory() || rootInfo.isSymbolicLink()) throw Error('Racine privée non conforme.');
  assertIdle();
  let removed = 0;
  let retained = 0;
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    if (!/^database-\d{8}-\d{6}-[0-9a-f-]{36}$/.test(entry.name)) continue;
    const dir = path.join(root, entry.name);
    if (!entry.isDirectory() || entry.isSymbolicLink()) throw Error('Dossier de tentative non conforme.');
    const pass = path.join(dir, 'pgpass.conf');
    if (!fs.existsSync(pass)) continue;
    const info = fs.lstatSync(pass);
    if (!info.isFile() || info.isSymbolicLink() || info.nlink !== 1 || path.dirname(fs.realpathSync(pass)).toLowerCase() !== fs.realpathSync(dir).toLowerCase()) throw Error('Fichier pgpass non conforme.');
    const dump = path.join(dir, 'staging.dump');
    // Ne nettoyer ici que les tentatives échouées prouvées par dump vide + log.
    if (!fs.existsSync(dump) || fs.lstatSync(dump).isSymbolicLink() || fs.statSync(dump).size !== 0 || !fs.existsSync(path.join(dir, 'database.log')) || fs.existsSync(path.join(dir, 'manifest.json'))) { retained++; continue; }
    fs.unlinkSync(pass);
    removed++;
  }
  return { removedPgpassFiles: removed, retainedForReview: retained, logsPreserved: true, secureErasureGuaranteed: false };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const [mode, caPath, host, ...extra] = process.argv.slice(2);
    if (mode === 'cleanup' && !caPath && !host && !extra.length) {
      const result = cleanFailedPgpass(path.join(os.homedir(), 'PlanetLS-prive'), () => {
        const r = docker(['--host', dockerEndpoint, 'ps', '--filter', 'label=planetls.backup', '--format', '{{.ID}}']);
        if (r.error || r.status !== 0 || r.stdout.trim()) throw Error('Nettoyage refusé : état Docker inconnu ou sauvegarde active.');
      });
      console.log(JSON.stringify(result));
    } else {
      if (!['inspect', 'verify'].includes(mode) || !caPath || extra.length || (mode === 'inspect' && host) || (mode === 'verify' && !host)) throw Error('Usage TLS invalide.');
      const metadata = inspectCa(caPath);
      if (mode === 'verify') {
        const r = docker(tlsArguments(caPath, host));
        if (r.error || r.status !== 0) throw Error('Certificat non lisible dans le conteneur ; aucune permission modifiée.');
        Object.assign(metadata, await verifyPeer(caPath, host));
      }
      console.log(JSON.stringify(metadata));
    }
  } catch (error) {
    console.error(`Validation TLS/nettoyage non abouti (${error.code || 'contrôle refusé'}). Vérifier le certificat, sa lisibilité et Docker dans votre terminal ; aucune permission Windows modifiée.`);
    process.exitCode = 1;
  }
}
