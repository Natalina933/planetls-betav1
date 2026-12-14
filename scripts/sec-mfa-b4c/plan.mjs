import { readFileSync } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { evaluateResources } from '../sec-g03-http/plan.mjs';

export const budget = Object.freeze({ dockerMiB: 2048, dockerReserveMiB: 768,
  windowsFreeMiB: 3584, diskFreeGiB: 16, cpu: 2 });
export const limits = Object.freeze({ dbMiB: 1280, authMiB: 384, restMiB: 256, probeMiB: 128 });
export const ports = Object.freeze([58430, 58431]);
export const sqlPath = 'docs/sql-proposals/sec-mfa-01b-admin-grants.sql';
export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
export function sourceDigest() {
  return sha256(readFileSync(new URL(`../../${sqlPath}`, import.meta.url)));
}
export function identity(daemonId) {
  if (typeof daemonId !== 'string' || !daemonId.trim()) throw new Error('Daemon non identifié.');
  const token = randomUUID();
  return { token, daemonId, label: 'fr.planetls.sec-mfa-b4c', name: `planetls-mfa-b4c-${token}` };
}
// Reuse the existing pure resource gate; never infer VM availability from its capacity.
export function preflight(sample, now = Date.now()) {
  const checks = evaluateResources(sample, budget);
  const reasons = [...checks.reasons];
  if (!Number.isSafeInteger(sample.measuredAt) || now < sample.measuredAt || now - sample.measuredAt > 60000)
    reasons.push('Mesures absentes ou âgées de plus de 60 secondes.');
  if (sample.context !== 'desktop-linux' || !sample.daemonId || sample.activeContainers !== 0)
    reasons.push('Contexte, identité ou absence de conteneurs actifs non confirmés.');
  if (sample.postgresVersion !== '17.11' || sample.authCompatibilityReviewed !== true)
    reasons.push('Versions PostgreSQL/Auth représentatives non approuvées.');
  for (const role of ['db', 'auth', 'rest']) if (!/^sha256:[a-f0-9]{64}$/.test(sample.images?.[role] ?? ''))
    reasons.push(`Image locale non épinglée : ${role}`);
  if (sample.sqlSha256 !== sourceDigest()) reasons.push('Empreinte SQL différente.');
  return { ready: reasons.length === 0, reasons };
}
// Strict projection: never retain free-form errors, identities, headers or response bodies.
export function evidence(row) {
  if (!/^B4C-\d{2}$/.test(row.id) || !['fresh', 'existing'].includes(row.target)
    || !['NOT RUN', 'PASS', 'FAIL', 'BLOCKED'].includes(row.status)
    || !/^[a-f0-9]{64}$/.test(row.sourceSha256)) throw new Error('Preuve invalide.');
  if (row.status === 'PASS' && (row.executed !== true || row.assertionsPassed !== true))
    throw new Error('PASS sans exécution et assertions interdit.');
  return { id: row.id, target: row.target, status: row.status, sourceSha256: row.sourceSha256 };
}
