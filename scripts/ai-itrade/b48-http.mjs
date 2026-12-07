// Actual original HTTP acceptance, restricted to the existing guarded synthetic A.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createB9TestHttp } from './b9-test-http.mjs';
import { directory, loadTestState } from './test-config.mjs';
import { createClient } from './migration/http.mjs';
import { lockedJournal, privateJsonRead, privateJsonWrite } from './migration/private-io.mjs';
import { executeImport, planImport, reconcileImport } from './migration/import.mjs';
import { digest, makeBundle, openBundle, sealBundle } from './migration/format.mjs';

const h = await createB9TestHttp(), { values } = loadTestState();
const work = resolve(directory, '../migrations/B48'), calls = [], checks = [];
const reportPath = '.artifacts/itrade-test/B48/http.json';
const report = { status: 'IN_PROGRESS', calls, checks, newModelRequests: 0 };
const save = () => privateJsonWrite(reportPath, report, { replace: true });
try {
  const profile = await privateJsonRead(resolve(work, 'own-target-profile.json'));
  assert.equal(profile.apiBaseUrl, values.NEXT_PUBLIC_API_URL); assert.equal(profile.environment, 'test');
  assert.equal(profile.enterpriseId, h.fixture.enterprises[0].id);
  const { client, readContext } = await createClient(resolve(work, 'own-target-profile.json'), { onRequest: row => calls.push(row) });
  const target = await readContext(); assert.equal(target.enterprise.synthetic, true);
  const example = JSON.parse(await readFile('scripts/ai-itrade/migration/examples/three-industries.json', 'utf8'));
  const plan = planImport(example, target); assert.equal(plan.counts.operations, 40);
  checks.push({ name: 'three-industry-plan-no-business-writes', pass: !calls.some(r => r.method !== 'GET' && !r.path.endsWith('/login')), counts: plan.counts });
  const wrong = structuredClone(target); wrong.enterprise.synthetic = false;
  assert.throws(() => planImport(example, wrong), /SYNTHETIC_TARGET/);
  checks.push({ name: 'synthetic-to-real-target-prewrite-contract-rejection', pass: true, scope: 'Controlled context contract; no actual production connection' });
  const sealed = sealBundle(example), tampered = Buffer.from(sealed.bytes); tampered[tampered.length - 1] ^= 1;
  assert.throws(() => openBundle(tampered, sealed.key)); checks.push({ name: 'encrypted-package-tamper-rejected-offline', pass: true });
  const journalPath = resolve(work, 'http-example-journal.json');
  const first = await lockedJournal(journalPath, journal => executeImport(example, { client, target, journal, planHash: plan.planHash }));
  report.first = first; await save(); assert.equal(first.status, 'COMPLETE');
  const beforeRepeat = calls.length;
  const repeat = await lockedJournal(journalPath, journal => executeImport(example, { client, target, journal, planHash: plan.planHash }));
  report.repeat = repeat; assert.equal(repeat.status, 'COMPLETE'); assert.deepEqual(repeat.mappings, first.mappings);
  assert.ok(calls.slice(beforeRepeat).every(r => r.method === 'GET'));
  checks.push({ name: 'actual-files-original-api-import-and-repeat', pass: true, counts: first.counts, repeatBusinessWrites: 0 }); await save();

  // Controlled lost acknowledgement AFTER the real server successfully creates a task.
  const tiny = structuredClone(example); tiny.records = { marketing: [tiny.records.marketing[0]], trade: [], knowledge: [], catalog: [], archives: [] };
  tiny.records.marketing[0].sourceId = 'controlled-lost-ack-task';
  tiny.records.marketing[0].draft.product = '迁移断点核验合成任务'; tiny.assets = [];
  tiny.completeness.counts = { marketing: 1, trade: 0, knowledge: 0, catalog: 0, archives: 0 };
  const uncertainBundle = makeBundle(tiny), uncertainPlan = planImport(uncertainBundle, target);
  let createdId;
  const controlled = { ...client, async json(method, path, body) {
    const result = await client.json(method, path, body);
    if (method === 'POST' && path.endsWith('/marketing-tasks')) { createdId = result.id; throw new Error('CONTROLLED_ACK_LOSS'); }
    return result;
  } };
  const uncertainPath = resolve(work, 'http-uncertain-journal.json');
  const unknown = await lockedJournal(uncertainPath, journal => executeImport(uncertainBundle, { client: controlled, target, journal, planHash: uncertainPlan.planHash }));
  assert.equal(unknown.status, 'UNKNOWN'); assert.ok(createdId);
  const beforeUnknownRetry = calls.length;
  const stopped = await lockedJournal(uncertainPath, journal => executeImport(uncertainBundle, { client, target, journal, planHash: uncertainPlan.planHash }));
  assert.equal(stopped.status, 'UNKNOWN'); assert.ok(calls.slice(beforeUnknownRetry).every(r => r.method === 'GET'));
  const adopted = await lockedJournal(uncertainPath, journal => reconcileImport(uncertainBundle, { client, target, journal, planHash: uncertainPlan.planHash, mappings: { 'marketing:controlled-lost-ack-task': createdId } }));
  assert.equal(adopted.counts.marketing, 1);
  const resumed = await lockedJournal(uncertainPath, journal => executeImport(uncertainBundle, { client, target, journal, planHash: uncertainPlan.planHash }));
  assert.equal(resumed.status, 'COMPLETE');
  checks.push({ name: 'actual-create-controlled-ack-loss-fenced-then-explicitly-reconciled', pass: true, retryBusinessWrites: 0, finalStatus: resumed.status });

  // Original cross-enterprise knowledge authority denies before any create.
  const deniedProfile = { ...profile, enterpriseId: h.fixture.enterprises[1].id };
  const deniedPath = resolve(work, 'http-denied-profile.json'); await privateJsonWrite(deniedPath, deniedProfile, { replace: true });
  const denied = await createClient(deniedPath, { onRequest: row => calls.push(row) });
  const deniedTarget = await denied.readContext(), deniedPlan = planImport(example, deniedTarget), start = calls.length;
  await assert.rejects(lockedJournal(resolve(work, 'http-denied-journal.json'), journal => executeImport(example, { client: denied.client, target: deniedTarget, journal, planHash: deniedPlan.planHash })), error => error.status === 403);
  assert.ok(calls.slice(start).every(r => r.method === 'GET'));
  checks.push({ name: 'actual-original-knowledge-grant-denial-zero-business-writes', pass: true, httpStatus: 403 });
  assert.ok(calls.every(r => r.method === 'GET' || /\/(?:login|files|marketing-tasks|trade-documents|documents|batches)(?:\/[A-Za-z0-9_-]+)?$/.test(r.path)));
  report.status = 'PASS'; report.exampleId = example.packageId;
  report.sourceHashes = {};
  for (const file of ['format.mjs', 'import.mjs', 'export.mjs', 'private-io.mjs', 'http.mjs', 'cli.mjs']) report.sourceHashes[file] = digest(await readFile('scripts/ai-itrade/migration/' + file));
  await save(); console.log(JSON.stringify({ status: report.status, checks: checks.map(c => c.name), calls: calls.length, newModelRequests: 0 }));
} catch (error) {
  report.status = 'FAIL'; report.error = { code: error.code, message: String(error.message).split('\n')[0].slice(0, 160) }; await save(); throw error;
}
