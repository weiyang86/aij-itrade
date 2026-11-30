// Root evidence validation only: no replayed business writes, SMTP messages or paid model calls.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { directory, root } from '../../ai-itrade/test-config.mjs';
import { withTestDatabase } from '../../ai-itrade/test-database.mjs';
const kind = process.argv[2]; assert.equal(process.argv.length, 3); assert.ok(['languages', 'account', 'denials', 'regression'].includes(kind));
const artifact = name => JSON.parse(readFileSync(resolve(root, '.artifacts/itrade-test/' + name), 'utf8'));
if (kind === 'regression') {
  const e = artifact('B12-final-regression.json');
  assert.equal(e.status, 'PASS'); assert.equal(e.checks.length, 4);
  assert.ok(e.requests.every(row => row.pass)); assert.equal(e.modelRequests, 0);
  console.log(JSON.stringify({ status: 'PASS', checks: e.checks.length, requests: e.requests.length, modelRequests: 0 }));
} else if (kind === 'denials') {
  const denials = artifact('B12-business-denials.json'), boundaries = artifact('B12-overview-boundaries.json');
  assert.equal(denials.status, 'PASS'); assert.equal(boundaries.status, 'PASS');
  assert.equal(denials.checks.length, 4); assert.ok(denials.requests.every(row => row.pass));
  assert.ok(denials.cleanup.every(row => row.status === 'RESTORED'));
  assert.equal(boundaries.databaseWrites, 0); assert.ok(boundaries.requests.every(row => row.pass));
  assert.ok(boundaries.notRun.length === 2); // Preserve the immutable fixture limitations; never fake them as passed.
  console.log(JSON.stringify({ status: 'PASS', layer: 'actual audit rollback/member/lock/account HTTP, read-only boundary',
    requests: denials.requests.length + boundaries.requests.length, notRun: boundaries.notRun, modelRequests: 0 }));
} else if (kind === 'account') {
  const e = artifact('B12-account-http.json');
  assert.equal(e.status, 'PASS'); assert.equal(e.checks.length, 2); assert.equal(e.receipts.length, 2);
  assert.ok(e.requests.every(row => row.pass) && e.receipts.every(row => row.actualSmtpDiskReceipt));
  await withTestDatabase(async db => {
    const { rows: [member] } = await db.query('SELECT status,email_verified_at FROM member_user WHERE id=$1 AND deleted_at IS NULL', [e.memberId]);
    assert.equal(member.status, 'active'); assert.ok(member.email_verified_at);
    assert.equal((await db.query('SELECT 1 FROM client_workspace_membership WHERE member_id=$1 AND deleted_at IS NULL', [e.memberId])).rowCount, 0);
  });
  console.log(JSON.stringify({ status: 'PASS', requests: e.requests.length, receipts: e.receipts.length,
    tokenConfirmation: e.tokenConfirmationLayer, automaticWorkspaceGranted: false, modelRequests: 0 }));
} else {
  const e = artifact('B12-language-verified.json'), budget = artifact('B12-model-accounting.json');
  const denials = artifact('B12-language-denials.json'), native = artifact('B12-native-languages.json');
  assert.equal(denials.status, 'PASS'); assert.ok(denials.requests.every(row => row.pass));
  assert.equal(native.status, 'PASS'); assert.equal(native.checks.length, 10);
  assert.equal(e.status, 'HTTP_CHAIN_VERIFIED'); assert.equal(budget.status, 'PASS');
  assert.deepEqual(Object.keys(e.rows), ['zh-CN', 'en', 'id', 'th', 'vi']);
  const checkpoint = JSON.parse(readFileSync(resolve(directory, 'B12-languages-b12-five.json'), 'utf8'));
  for (const [code, row] of Object.entries(e.rows)) {
    assert.equal(row.status, 'HTTP_CHAIN_VERIFIED'); assert.equal(row.savedEditRevision, 2);
    assert.equal(row.export.selectedRevision, 2); assert.ok(row.export.sourceMatches && row.export.versionMatches);
    assert.equal(row.original.status, 'succeeded'); assert.ok(row.original.traceIds.length);
    assert.ok(checkpoint.rows[code].editIntent.reviewerNote.includes('专业译文质量'));
  }
  assert.equal(budget.budget.newSlots, 5); assert.ok(BigInt(budget.budget.newChargedAndReservedNanos) <= 150000000n);
  const runIds = Object.values(e.rows).map(row => row.runId);
  await withTestDatabase(async db => {
    const { rows } = await db.query('SELECT id,status FROM ai_agent_run WHERE id=ANY($1::text[])', [runIds]);
    assert.equal(rows.length, 5); assert.ok(rows.every(row => row.status === 'succeeded'));
  });
  console.log(JSON.stringify({ status: 'PASS', actualLanguages: Object.keys(e.rows), originalRuns: 5,
    additionalRequestsByThisValidator: 0, quality: 'functional and basic semantic checks; native-language professional QA NOT_RUN' }));
}
