import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { inspectCa, tlsArguments, verifyPeer, cleanFailedPgpass } from '../../scripts/diagnostics/dev-cloud-05c-tls.mjs';

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'planetls-tls-test-'));
  t.after(() => {
    const resolved = fs.realpathSync(root);
    assert.ok(resolved.toLowerCase().startsWith(fs.realpathSync(os.tmpdir()).toLowerCase() + path.sep));
    fs.rmSync(resolved, { recursive: true, force: true });
  });
  return root;
}

test('TLS : montage CA unique et lecture seule, chemin Windows avec espaces et parenthèses intact', () => {
  const ca = path.join(os.homedir(), 'PlanetLS-prive', 'prod-ca-2021 (1).crt');
  const args = tlsArguments(ca, 'aws-1-eu-west-3.pooler.supabase.com');
  assert.equal(args.filter(a => a === '--mount').length, 1);
  assert.equal(args[args.indexOf('--mount') + 1], `type=bind,source=${ca},target=/run/planetls-ca.crt,readonly`);
  assert.equal(args[args.indexOf('--network') + 1], 'none');
  assert.ok(args.includes('--read-only'));
});

test('TLS : refuse production, hôte non confirmé et injection de montage avant tout réseau', () => {
  const ca = path.join(os.tmpdir(), 'ca.crt');
  for (const host of ['db.dyqlixssykeecvtqmcxh.supabase.co', 'example.com', '127.0.0.1']) {
    assert.throws(() => tlsArguments(ca, host), /hors cible/);
    assert.throws(() => verifyPeer(ca, host), /hors cible/);
  }
  assert.throws(() => tlsArguments(`${ca},readonly=false`, 'aws-1-eu-west-3.pooler.supabase.com'), /montage/);
});

test('TLS : refuse certificat tronqué et clé privée sans Docker ni réseau', t => {
  const root = fixture(t);
  const ca = path.join(root, 'invalid.crt');
  fs.writeFileSync(ca, 'not a certificate');
  assert.throws(() => inspectCa(ca));
  fs.writeFileSync(ca, '-----BEGIN CERTIFICATE-----\ninvalid\n-----END CERTIFICATE-----\nPRIVATE KEY');
  assert.throws(() => inspectCa(ca), /certificat public/);
});

test('TLS : certificat privé fourni valide ; refus après expiration', t => {
  const ca = path.join(os.homedir(), 'PlanetLS-prive', 'prod-ca-2021 (1).crt');
  if (!fs.existsSync(ca)) { t.skip('Certificat local absent ; validation manuelle requise.'); return; }
  const metadata = inspectCa(ca);
  assert.equal(metadata.caValid, true);
  assert.match(metadata.subject, /Supabase Root 2021 CA/);
  assert.throws(() => inspectCa(ca, Date.parse(metadata.validTo) + 1), /expiré/);
  assert.throws(() => inspectCa(ca, Date.parse(metadata.validFrom) - 1), /pas encore valide/);
});

test('pgpass : enlève seulement le secret temporaire des tentatives échouées, conserve journaux et dump', t => {
  const root = fixture(t);
  const failed = path.join(root, `database-20261128-203838-${randomUUID()}`);
  const successful = path.join(root, `database-20261128-203839-${randomUUID()}`);
  for (const dir of [failed, successful]) {
    fs.mkdirSync(dir); fs.writeFileSync(path.join(dir, 'pgpass.conf'), 'fixture-no-password');
    fs.writeFileSync(path.join(dir, 'database.log'), 'diagnostic fixture');
  }
  fs.writeFileSync(path.join(failed, 'staging.dump'), '');
  fs.writeFileSync(path.join(successful, 'staging.dump'), 'fixture archive');
  fs.writeFileSync(path.join(successful, 'manifest.json'), '{}');
  const result = cleanFailedPgpass(root, () => {});
  assert.equal(result.removedPgpassFiles, 1);
  assert.equal(result.retainedForReview, 1);
  assert.equal(fs.existsSync(path.join(failed, 'pgpass.conf')), false);
  assert.equal(fs.readFileSync(path.join(failed, 'database.log'), 'utf8'), 'diagnostic fixture');
  assert.equal(fs.statSync(path.join(failed, 'staging.dump')).size, 0);
  assert.equal(fs.existsSync(path.join(successful, 'pgpass.conf')), true);
  assert.equal(cleanFailedPgpass(root, () => {}).removedPgpassFiles, 0);
});

test('pgpass : ne supprime rien si une sauvegarde est active ou si Docker est inconnu', t => {
  const root = fixture(t);
  assert.throws(() => cleanFailedPgpass(root, () => { throw Error('sauvegarde active'); }), /active/);
  assert.equal(fs.readdirSync(root).length, 0);
});
