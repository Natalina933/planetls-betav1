import test from 'node:test';
import assert from 'node:assert/strict';
import { budget, limits, preflight, sourceDigest, identity, evidence } from './plan.mjs';
import { main } from './run.mjs';
import { assertResource } from '../sec-g03-http/lifecycle.mjs';
const sample = () => ({ dockerFreeMiB: 2816, windowsFreeMiB: 3584, diskFreeGiB: 16, cpu: 2,
  occupiedPorts: [], measuredAt: Date.now(), context: 'desktop-linux', daemonId: 'synthetic', activeContainers: 0,
  postgresVersion: '17.11', authCompatibilityReviewed: true, sqlSha256: sourceDigest(),
  images: Object.fromEntries(['db', 'auth', 'rest'].map(k => [k, `sha256:${'a'.repeat(64)}`])) });
test('budget séquentiel borné et prévol pur accepté aux seuils', () => {
  assert.equal(Object.values(limits).reduce((a,b) => a+b, 0), budget.dockerMiB);
  assert.equal(preflight(sample()).ready, true);
});
test('refus des ressources absentes, insuffisantes ou périmées', () => {
  for (const key of ['dockerFreeMiB', 'windowsFreeMiB', 'diskFreeGiB', 'cpu']) {
    for (const value of [undefined, 0, NaN]) assert.equal(preflight({ ...sample(), [key]: value }).ready, false);
  }
  for (const change of [{ measuredAt: 0 }, { measuredAt: Date.now()+10000 }, { occupiedPorts: [58431] },
    { activeContainers: 1 }, { daemonId: '' }, { context: 'remote' }, { postgresVersion: '17.6' },
    { authCompatibilityReviewed: false }, { images: {} }, { sqlSha256: 'changed' }])
    assert.equal(preflight({ ...sample(), ...change }).ready, false);
});
test('aucune commande de campagne ou nettoyage accessible', () => {
  assert.equal(main(['--plan']).executionEnabled, false);
  for (const arg of ['--run', '--apply', '--cleanup', '--approve']) assert.throws(() => main([arg]));
});
test('preuves projetées sans champs secrets et sans PASS simulé', () => {
  const row = { id: 'B4C-01', target: 'fresh', status: 'PASS', sourceSha256: sourceDigest(), password: 'private' };
  assert.throws(() => evidence(row));
  assert.deepEqual(Object.keys(evidence({ ...row, executed: true, assertionsPassed: true })), ['id','target','status','sourceSha256']);
});
test('contrôle de nettoyage historique réutilisé : refus de cible étrangère', () => {
  const run = identity('synthetic');
  assert.throws(() => assertResource({ id: 'foreign' }, { id: 'foreign', createdByThisRun: false }, run, 'synthetic'));
  assert.throws(() => identity(''));
});
