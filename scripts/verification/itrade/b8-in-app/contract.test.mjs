import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { assertDetail, assertPage, assertSafeError, cookieShape, jobState, notice, parseArguments,
  recognitionIdsFromArtifact, requiredTests, resultStatus, safeRow } from './contract.mjs';
import { auditFaultPlan } from './audit-fault.mjs';

const id = '13234e21-1283-46c6-a833-60f2ff5b9ae1', cid = 'b8_inapp_synthetic-cid';
const summary = { id, title: notice.title, createdAt: '2026-11-28T12:00:00.000Z', readAt: null };
const page = { items: [summary], page: 1, pageSize: 100, total: 1 };
test('execution gate rejects missing, duplicate and unknown flags before any dependency/configuration import', () => {
  for (const args of [[], ['--help'], ['--execute', '--execute'], ['--execute', '--live-models'], ['--reviewed-audit-fault']]) {
    assert.throws(() => parseArguments(args));
    const child = spawnSync(process.execPath, [fileURLToPath(new URL('./main.mjs', import.meta.url)), ...args], { encoding: 'utf8', timeout: 5000 });
    assert.equal(child.status, 2); assert.equal(child.stdout, ''); assert.match(child.stderr, /explicit-execute-required/);
    assert.doesNotMatch(child.stderr, /ERR_MODULE_NOT_FOUND|TEST_DATABASE_URL|password|postgresql:\/\//);
  }
  assert.deepEqual(parseArguments(['--execute']), { stateFixtures: false, auditFault: false });
  assert.deepEqual(parseArguments(['--execute', '--reviewed-state-fixtures', '--reviewed-audit-fault']), { stateFixtures: true, auditFault: true });
});
test('importing main succeeds without project node_modules, private configuration or side effects', async () => {
  const result = await import('./main.mjs'); assert.equal(typeof result.execute, 'function');
});
test('only original completed Job state is successful; unknown and dead cannot silently pass', () => {
  assert.equal(jobState('completed'), 'SUCCEEDED');
  for (const status of ['pending', 'running', 'retry']) assert.equal(jobState(status), 'WAIT');
  for (const status of ['failed', 'dead', 'cancelled']) assert.equal(jobState(status), 'FAILED');
  for (const status of ['succeeded', 'retry_wait', null, '']) assert.equal(jobState(status), 'INVALID');
});
test('summary response rejects body, owner scope, HTML, external links, invalid filtering and unstable ordering', () => {
  assertPage(page, 1, 100, 'all'); assertPage(page, 1, 100, 'unread');
  for (const item of [{ ...summary, body: notice.body }, { ...summary, recipientId: id }, { ...summary, title: '<script>secret</script>' }, { ...summary, title: 'https://foreign.invalid' }])
    assert.throws(() => assertPage({ ...page, items: [item] }, 1, 100, 'all'));
  assert.throws(() => assertPage(page, 1, 100, 'read'));
  assert.throws(() => assertPage({ ...page, total: 0 }, 1, 100, 'all'));
  assert.throws(() => assertPage({ ...page, items: [summary, summary], total: 2 }, 1, 100, 'all'));
  const earlier = { ...summary, id: '23234e21-1283-46c6-a833-60f2ff5b9ae1', createdAt: '2026-11-27T12:00:00.000Z' };
  assertPage({ ...page, items: [summary, earlier], total: 2 }, 1, 100, 'all');
  assert.throws(() => assertPage({ ...page, items: [earlier, summary], total: 2 }, 1, 100, 'all'));
});
test('detail permits only fixed generic plain text and exact DTO shape', () => {
  assertDetail({ ...summary, body: notice.body }, id);
  for (const body of ['<b>business</b>', 'https://foreign.invalid', 'synthetic confidential source'])
    assert.throws(() => assertDetail({ ...summary, body }, id));
  assert.throws(() => assertDetail({ ...summary, body: notice.body, token: 'secret' }, id));
});
test('error responses reject notification content, JWTs, cookies, credentials and database URLs', () => {
  const error = { data: null, error: { correlationId: cid, message: 'Notification inbox unavailable' } };
  assertSafeError(error, JSON.stringify(error), cid, ['synthetic-secret-password']);
  const foundationError = { success: false, data: null, message: 'Permission denied' };
  assertSafeError(foundationError, JSON.stringify(foundationError), cid);
  assert.throws(() => assertSafeError({ ...foundationError, message: 'raw internal error' }, '{}', cid));
  assert.throws(() => assertSafeError({ ...foundationError, extra: 'private' }, '{}', cid));
  for (const text of [notice.title, notice.body, 'Bearer synthetic-jwt', 'postgresql://test:secret@127.0.0.1/db', 'synthetic-secret-password', 'PrismaClientKnownRequestError', 'SELECT body FROM notification_in_app_message']) {
    const bad = { ...error, extra: text };
    assert.throws(() => assertSafeError(bad, JSON.stringify(bad), cid, ['synthetic-secret-password']));
  }
  assert.throws(() => assertSafeError({ ...error, data: { body: notice.body } }, '{}', cid));
  assert.throws(() => assertSafeError(error, JSON.stringify(error), 'wrong-cid'));
});
test('safe report projection never copies errors, cookies, body, headers, SQL or unknown source fields', () => {
  const row = safeRow({ name: 'synthetic-check', status: 'PASS', messageId: id, correlationId: cid, count: 1,
    body: 'private body', title: 'private title', token: 'secret', headers: { cookie: 'secret' }, error: 'SQL stack', sql: 'SELECT private' });
  assert.deepEqual(row, { name: 'synthetic-check', status: 'PASS', correlationId: cid, messageId: id, count: 1 });
  assert.throws(() => safeRow({ name: 'raw business text\n', status: 'FAIL' }));
  assert.throws(() => safeRow({ name: 'check', status: 'PASS', memberId: 'eyJ.fake.token' }));
  assert.throws(() => safeRow({ name: 'check', status: 'PASS', count: -1 }));
});
test('G report is a hint with only actual recognitionId fields; no assumed member/type/enterprise fields', () => {
  assert.deepEqual(recognitionIdsFromArtifact({ status: 'FAIL', records: [{ recordId: 'doc1', recognitionId: 'recognition1' }, { recognitionId: 'recognition1' }, {}] }), ['recognition1']);
  assert.throws(() => recognitionIdsFromArtifact({ records: null }));
});
test('unfinished mandatory paths cannot produce PASS; cleanup failures dominate readiness', () => {
  const complete = requiredTests.map(name => ({ name, status: 'PASS' }));
  assert.equal(resultStatus(complete), 'PASS');
  assert.equal(resultStatus(complete.slice(0, -1)), 'INCOMPLETE');
  assert.equal(resultStatus([{ name: requiredTests[0], status: 'NOT_READY' }], true), 'NOT_READY');
  assert.equal(resultStatus([...complete, { name: 'cleanup', status: 'CLEANUP_REQUIRED' }], true), 'FAIL');
});
test('audit fault SQL is bound to exact original action/CID/project/recipient/message/synthetic record and rejects injection', () => {
  const input = { objectName: 'b8_inapp_fault_' + 'a'.repeat(24), projectId: 'synthetic-project', memberId: 'synthetic-member',
    messageId: id, eventId: 'synthetic-event', recordId: 'synthetic-record', correlationId: cid };
  const plan = auditFaultPlan(input);
  for (const marker of ["NEW.module='aij-notification'", "NEW.action='in_app_read'", "NEW.status='success'", "NEW.resource_type='notification_in_app_message'",
    "NEW.resource_id='" + id, "->>'projectId'='synthetic-project'", "->>'recipientId'='synthetic-member'", "->>'correlationId'='" + cid,
    'r.synthetic=true', "e.id='synthetic-event'", "r.id='synthetic-record'"]) assert.ok(plan.createFunction.includes(marker), marker);
  assert.match(plan.createTrigger, /BEFORE INSERT ON public.audit_log/);
  assert.match(plan.dropTrigger, /DROP TRIGGER IF EXISTS b8_inapp_fault_[a-f0-9]+ ON public.audit_log/);
  for (const field of Object.keys(input)) assert.throws(() => auditFaultPlan({ ...input, [field]: "x'; DROP TABLE member_user;--" }));
});
test('tool contains no direct message insertion, provider invocation, model endpoints or rate-limit reset', () => {
  const source = readFileSync(new URL('./main.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /INSERT\s+INTO\s+(?:public\.)?notification_in_app_message|provider\.deliver|requestDelivery\(/i);
  assert.doesNotMatch(source, /\/ai-center|\/recognitions|\/executions|DELETE\s+FROM\s+.*rate|TRUNCATE/i);
  assert.ok(source.includes('withTestDatabase')); assert.ok(source.includes('finally'));
});
test('cookie parser accepts only original named JWT cookie, never an injected header', () => {
  assert.equal(cookieShape('ai_itrade_test_client_session=aaa.bbb.ccc'), true);
  for (const value of ['Bearer aaa.bbb.ccc', 'wrong=aaa.bbb.ccc', 'ai_itrade_test_client_session=aaa.bbb.ccc; attacker=yes', 'ai_itrade_test_client_session=aaa.bbb.ccc\r\nx-secret:x']) assert.equal(cookieShape(value), false);
});
