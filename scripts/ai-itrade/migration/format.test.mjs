import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { FORMAT, assetKey, canonical, digest, makeBundle, openBundle, packageFingerprint, sealBundle, validateBundle } from './format.mjs';

export function sampleBundle() {
  const source = { projectId: 'ai-itrade', enterpriseId: 'example-enterprise', workspaceId: 'example-workspace', actorId: 'example-operator', synthetic: true, apiOrigin: 'http://127.0.0.1:4776', sourceSha: 'a'.repeat(40) };
  const records = { marketing: [], trade: [], knowledge: [], catalog: [], archives: [] };
  records.trade.push({ sourceId: 'trade-1', sourceRevision: 1, createdAt: '2026-12-07T00:00:00.000Z', updatedAt: '2026-12-07T00:00:00.000Z', snapshot: { versions: [] }, sourceMode: 'text', fileKey: null, originalStep: 5,
    draft: { documentType: 'other', text: '合成迁移验收资料，不代表真实交易。', fields: [] } });
  return makeBundle({ source, records, assets: [], completeness: { counts: { marketing: 0, trade: 1, knowledge: 0, catalog: 0, archives: 0 }, archivalOnly: ['Historical AI runs and billing are not restored as live execution.'], notes: [] } });
}
function modify(operation) {
  const b = structuredClone(sampleBundle()); operation(b); b.packageId = packageFingerprint(b); return b;
}
test('content identity is stable across export time but binds scope and business content', () => {
  const a = sampleBundle(), b = structuredClone(a); b.createdAt = '2026-12-08T00:00:00.000Z';
  assert.equal(a.format, FORMAT); assert.equal(a.packageId, packageFingerprint(b));
  b.source.enterpriseId = 'another-enterprise'; assert.notEqual(a.packageId, packageFingerprint(b));
  assert.equal(canonical({ b: 2, a: 1 }), canonical({ a: 1, b: 2 }));
});
test('authenticated encrypted packages round-trip UTF8 with distinct random nonces', () => {
  const b = sampleBundle(), key = randomBytes(32), a = sealBundle(b, key), c = sealBundle(b, key);
  assert.deepEqual(openBundle(a.bytes, key), b); assert.notDeepEqual(a.bytes, c.bytes);
  assert.ok(!a.bytes.includes(Buffer.from(b.records.trade[0].draft.text)));
});
test('modified ciphertext, auth tag, wrong key and unknown envelope version are rejected', () => {
  const { bytes, key } = sealBundle(sampleBundle());
  for (const index of [0, 35, bytes.length - 1]) { const copy = Buffer.from(bytes); copy[index] ^= 1; assert.throws(() => openBundle(copy, key)); }
  assert.throws(() => openBundle(bytes, randomBytes(32))); assert.throws(() => openBundle(bytes, Buffer.alloc(0)));
});
test('untrusted JSON cannot downgrade synthetic classification or inject identities/secrets', () => {
  assert.throws(() => validateBundle(modify(b => { b.classification = 'business'; })), /MIGRATION_CLASSIFICATION/);
  assert.throws(() => validateBundle(modify(b => { b.records.trade[0].snapshot.passwordHash = 'do-not-export'; })), /MIGRATION_SECRET/);
  assert.throws(() => validateBundle(modify(b => { b.records.trade[0].snapshot = JSON.parse('{"__proto__":{"admin":true}}'); })), /MIGRATION_SECRET/);
  assert.throws(() => validateBundle(modify(b => { b.identities = []; })), /MIGRATION_EXTRA_FIELD/);
});
test('counts, unique record identities, required fields, scope and source URLs are checked', () => {
  assert.throws(() => validateBundle(modify(b => { b.completeness.counts.trade = 0; })), /MIGRATION_COUNT/);
  assert.throws(() => validateBundle(modify(b => { b.records.trade.push(b.records.trade[0]); b.completeness.counts.trade = 2; })), /MIGRATION_DUPLICATE/);
  assert.throws(() => validateBundle(modify(b => { delete b.records.trade[0].draft; })), /MIGRATION_FIELD_MISSING/);
  assert.throws(() => validateBundle(modify(b => { b.source.apiOrigin = 'http://remote.example.invalid'; })), /MIGRATION_SOURCE_URL/);
  assert.throws(() => validateBundle(modify(b => { b.source.apiOrigin = 'https://user:secret@example.invalid'; })), /MIGRATION_SOURCE_URL/);
});
test('assets bind bytes, length, MIME, name and reference without filesystem paths', () => {
  const data = Buffer.from('%PDF-1.4\nsynthetic fixture'), asset = { key: '', role: 'trade-original', originalName: '合成资料.pdf', mimeType: 'application/pdf', size: data.length, sha256: digest(data), data: data.toString('base64') }; asset.key = assetKey(asset);
  const valid = modify(b => { b.assets.push(asset); b.records.trade[0].sourceMode = 'file'; b.records.trade[0].fileKey = asset.key; });
  assert.equal(validateBundle(valid), valid);
  for (const edit of [a => { a.data = Buffer.from('changed').toString('base64'); }, a => { a.size++; }, a => { a.originalName = '../escape.pdf'; }, a => { a.mimeType = 'application/x-sh'; }]) {
    const bad = structuredClone(valid); edit(bad.assets[0]); bad.packageId = packageFingerprint(bad); assert.throws(() => validateBundle(bad));
  }
  assert.throws(() => validateBundle(modify(b => { b.records.trade[0].sourceMode = 'file'; b.records.trade[0].fileKey = 'missing'; })), /MIGRATION_FILE_MISSING/);
});
test('complete original limits are enforced before any importer can write', () => {
  assert.throws(() => validateBundle(modify(b => { b.records.trade[0].draft.text = 'x'.repeat(100001); })), /MIGRATION_TEXT/);
  assert.throws(() => validateBundle(modify(b => { b.records.trade[0].draft.fields = [{ id: 'a', label: '金额', value: '1', provenance: 'ai' }]; })), /manual/);
  assert.throws(() => validateBundle(modify(b => { b.records.trade[0].sourceRevision = 0; })), /MIGRATION_INTEGER/);
  assert.throws(() => validateBundle(modify(b => { b.records.trade[0].snapshot = { deep: { unexpected: undefined } }; })), /MIGRATION_UNDEFINED/);
});
