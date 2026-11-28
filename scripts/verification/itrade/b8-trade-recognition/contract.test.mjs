import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { parseArguments, source, types, validateSuggestion, manualReview, validateReference, same, scopedKey, safeRejection } from './contract.mjs';

test('expired cached sessions accept only original auth rejection while business errors retain CID contract', () => {
  const auth = { success: false, data: null, message: 'Invalid credentials or authorization' };
  assert.equal(safeRejection(auth, 'cid', '/client/auth/me'), true);
  assert.equal(safeRejection(auth, 'cid', '/client/plugins/ai-itrade/trade-documents'), false);
  assert.equal(safeRejection({ ...auth, data: { id: 'leak' } }, 'cid', '/client/auth/me'), false);
  assert.equal(safeRejection({ ...auth, token: 'leak' }, 'cid', '/client/auth/me'), false);
  assert.equal(safeRejection({ data: null, error: { correlationId: 'other' } }, 'cid', '/client/plugins/ai-itrade/trade-documents'), false);
  assert.equal(safeRejection({ data: null, error: { correlationId: 'cid' } }, 'cid', '/client/plugins/ai-itrade/trade-documents'), true);
});

const suggestion = (quote, occurrence, start, end) => ({ documentType: 'contract', summary: 'Synthetic summary',
  fields: [{ id: 'amount', label: 'Amount', value: '12', quote, occurrence, start, end }] });

test('import and rejected CLI cannot load configuration, credentials or project dependencies', () => {
  const directory = fileURLToPath(new URL('.', import.meta.url));
  const main = new URL('./main.mjs', import.meta.url);
  // Permission sandbox allows ONLY this new directory. Project imports/private reads/writes would fail.
  const imported = spawnSync(process.execPath, ['--permission', '--allow-fs-read=' + directory,
    '--input-type=module', '--eval', 'await import(' + JSON.stringify(main.href) + ')'], { env: {}, encoding: 'utf8' });
  assert.equal(imported.status, 0, 'Pure import must work with no project/private file access');
  assert.equal(imported.stdout, '');
  const rejected = spawnSync(process.execPath, ['--permission', '--allow-fs-read=' + directory, fileURLToPath(main)], { env: {}, encoding: 'utf8' });
  assert.equal(rejected.status, 2); assert.equal(rejected.stdout, '');
  assert.deepEqual(JSON.parse(rejected.stderr), { status: 'REJECTED', test: 'explicit-execute-required' });
});

test('only the two explicit execution forms are accepted', () => {
  assert.deepEqual(parseArguments(['--execute']), { liveModels: false });
  assert.deepEqual(parseArguments(['--execute', '--live-models']), { liveModels: true });
  for (const args of [[], ['--live-models'], ['--execute', '--execute'], ['--execute', '--live-models', '--live-models'],
    ['--live-models', '--execute'], ['--execute', '--reset'], ['--execute', '--mock']]) assert.throws(() => parseArguments(args));
});

test('UTF-16 offsets include astral characters and one-based overlapping occurrence', () => {
  const draft = { documentType: 'contract', text: '🧪aaa USD 12' };
  assert.equal(validateSuggestion(suggestion('aa', 2, 3, 5), draft), true);
  assert.equal(validateSuggestion(suggestion('🧪', 1, 0, 2), draft), true);
  assert.throws(() => validateSuggestion(suggestion('aa', 2, 2, 4), draft));
  assert.throws(() => validateSuggestion(suggestion('aa', 0, 2, 4), draft));
  assert.throws(() => validateSuggestion(suggestion('aa', 3, 4, 6), draft));
  assert.throws(() => validateSuggestion(suggestion('USD 13', 1, 6, 12), draft));
});

test('acceptance rejects mismatched source type, forged fields and unusable model output', () => {
  const draft = { documentType: 'contract', text: 'USD 12' }, valid = suggestion('USD 12', 1, 0, 6);
  const cases = [
    { ...valid, documentType: 'invoice' }, { ...valid, summary: '' }, { ...valid, summary: 'x'.repeat(2001) },
    { ...valid, fields: [] }, { ...valid, fields: Array.from({ length: 17 }, () => valid.fields[0]) },
    { ...valid, fields: [...valid.fields, valid.fields[0]] }, { ...valid, runId: 'forged' },
    { ...valid, fields: [{ ...valid.fields[0], quote: 'USD  12' }] },
    { ...valid, fields: [{ ...valid.fields[0], start: 0.5 }] },
    { ...valid, fields: [{ ...valid.fields[0], source: 'forged' }] },
  ];
  for (const value of cases) assert.throws(() => validateSuggestion(value, draft));
  const human = manualReview(valid);
  assert.notEqual(human.summary, valid.summary);
  assert.deepEqual(Object.keys(human.fields[0]).sort(), ['id', 'label', 'value']);
  assert.equal(valid.fields[0].quote, 'USD 12');
});

test('stable three-source namespace and keys survive reruns without new paid identities', () => {
  const identity = { instanceId: 'synthetic-instance', projectId: 'synthetic-project', repository: '/synthetic/repository' };
  const ref = { version: 1, ...identity, slots: types.map((type, i) => ({ type, key: 'fixed-key-synthetic-' + i,
    sourceRevision: 1, runId: 'original-run-' + i, evidence: {} })) };
  assert.equal(validateReference(ref, identity), true);
  assert.throws(() => validateReference({ ...ref, instanceId: 'other' }, identity));
  const duplicate = structuredClone(ref); duplicate.slots[1].runId = duplicate.slots[0].runId;
  assert.throws(() => validateReference(duplicate, identity));
  const unexpectedEvidence = structuredClone(ref); unexpectedEvidence.slots[0].evidence.cookie = 'forbidden';
  assert.throws(() => validateReference(unexpectedEvidence, identity));
  assert.throws(() => validateReference({ ...ref, slots: [...ref.slots, ref.slots[0]] }, identity));
  for (const type of types) {
    assert.deepEqual(source(type, identity.instanceId), source(type, identity.instanceId));
    assert.ok(source(type, identity.instanceId).text.length < 6000);
  }
  const first = scopedKey('p', 'e', 'w', 'r', 'member', 'same-client-key');
  assert.equal(first, scopedKey('p', 'e', 'w', 'r', 'member', 'same-client-key'));
  assert.notEqual(first, scopedKey('p', 'e', 'w', 'r', 'other-member', 'same-client-key'));
  assert.equal(same({ at: new Date('2026-01-01Z') }, { at: new Date('2026-01-02Z') }), false);
});
