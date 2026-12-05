import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { verifyStorage } from '../../scripts/diagnostics/dev-cloud-05c-verify-storage.mjs';

function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'planetls-storage-fixture-'));
  fs.mkdirSync(path.join(root, 'objects'));
  const key = 'synthetic.txt';
  const identity = createHash('sha256').update(`housing-photos\0${key}`).digest('hex');
  const bytes = Buffer.from('synthetic');
  const manifest = { projectRef: 'rhvyvpuqnsgrgacbwwqf', complete: true,
    startedAt: '2026-12-05T18:56:04Z', finishedAt: '2026-12-05T18:56:05Z',
    buckets: [{ id: 'housing-photos' }], objects: [{ bucket: 'housing-photos', key,
      local: `objects/${identity}`, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') }] };
  const save = () => fs.writeFileSync(path.join(root, 'manifest.json'), JSON.stringify(manifest));
  fs.writeFileSync(path.join(root, 'objects', identity), bytes);
  save();
  return { root, manifest, save, objectPath: path.join(root, 'objects', identity) };
}

function cleanup(root: string) {
  assert.ok(!fs.lstatSync(root).isSymbolicLink());
  const resolved = fs.realpathSync(root);
  assert.equal(path.dirname(resolved), fs.realpathSync(os.tmpdir()));
  assert.ok(path.basename(resolved).startsWith('planetls-storage-fixture-'));
  fs.rmSync(resolved, { recursive: true, force: true });
}

test('Archive synthétique intacte : résultat sans clé privée et sans validation implicite de S0', async () => {
  const f = fixture();
  try {
    const result = await verifyStorage(f.root);
    assert.equal(result.storageIntegrity, 'PASS');
    assert.equal(result.files, 1);
    assert.equal(result.databaseSnapshotConsistencyVerified, false);
    assert.equal(result.restoreVerified, false);
    assert.ok(!JSON.stringify(result).includes('synthetic.txt'));
  } finally { cleanup(f.root); }
});

test('Corruption de même longueur, fichier absent et fichier non référencé refusés', async () => {
  for (const mode of ['corrupt', 'missing', 'extra']) {
    const f = fixture();
    try {
      if (mode === 'corrupt') fs.writeFileSync(f.objectPath, 'corrupted');
      if (mode === 'missing') fs.unlinkSync(f.objectPath);
      if (mode === 'extra') fs.writeFileSync(path.join(f.root, 'objects', 'unlisted'), 'synthetic');
      await assert.rejects(verifyStorage(f.root));
    } finally { cleanup(f.root); }
  }
});

test('Traversée, doublon, bucket inconnu, taille et manifeste incomplet refusés', async () => {
  for (const mode of ['path', 'duplicate', 'bucket', 'size', 'incomplete', 'project']) {
    const f = fixture();
    try {
      if (mode === 'path') f.manifest.objects[0].local = '../outside';
      if (mode === 'duplicate') f.manifest.objects.push({ ...f.manifest.objects[0] });
      if (mode === 'bucket') f.manifest.objects[0].bucket = 'other';
      if (mode === 'size') f.manifest.objects[0].bytes++;
      if (mode === 'incomplete') f.manifest.complete = false;
      if (mode === 'project') f.manifest.projectRef = 'other';
      f.save();
      await assert.rejects(verifyStorage(f.root));
    } finally { cleanup(f.root); }
  }
});
