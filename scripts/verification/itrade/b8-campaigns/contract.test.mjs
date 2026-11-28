import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { apiUrl, webUrl, campaignsPath as cp, tasksPath as tp, generationsPath as gp, required,
  assertTargets, assertRequestTarget, parseOptions, makeEvidence, selectSavedVersion, assertDetail, auditMatches, templates } from './contract.mjs';

test('fixed test targets reject foreign ports, database identity, container and volume', () => {
  const values = { NEXT_PUBLIC_API_URL: apiUrl, WEB_URL: webUrl, COOKIE_PREFIX: 'ai_itrade_test', PROJECT_ID: 'ai-itrade', APP_ENV: 'test', RUNTIME_PROFILE: 'project' };
  const profile = { port: 55440, database: 'ai_itrade_test', user: 'ai_itrade_test', container: 'ai-itrade-test-postgres', volume: 'ai-itrade-test-postgres-data' };
  assertTargets(values, profile);
  for (const patch of [{ NEXT_PUBLIC_API_URL: 'http://localhost:4776/api' }, { NEXT_PUBLIC_API_URL: 'http://127.0.0.1:3656/api' },
    { WEB_URL: 'https://example.test' }, { COOKIE_PREFIX: 'foreign' }, { PROJECT_ID: 'aij-foundation' }, { APP_ENV: 'development' }, { RUNTIME_PROFILE: 'host' }]) {
    assert.throws(() => assertTargets({ ...values, ...patch }, profile));
  }
  for (const patch of [{ port: 55433 }, { database: 'aij_foundation' }, { user: 'postgres' }, { container: 'foreign' }, { volume: 'foreign' }]) {
    assert.throws(() => assertTargets(values, { ...profile, ...patch }));
  }
});

test('request fence permits draft operations and read-only original sources; no model or publishing writes', () => {
  for (const [path, method] of [[cp, 'POST'], [cp, 'GET'], [cp + '/synthetic', 'PATCH'], [cp + '/synthetic/versions', 'GET'],
    [tp + '?enterpriseId=synthetic', 'GET'], [tp + '/synthetic', 'GET'], [gp + '/task/requests/generation', 'GET'],
    ['/client/auth/me', 'GET'], ['/client/auth/login', 'POST'], ['/client/auth/logout', 'POST']]) {
    assert.ok(assertRequestTarget(path, method).startsWith(apiUrl));
  }
  for (const [path, method] of [[gp + '/task', 'POST'], [gp + '/task/requests/generation/refresh', 'POST'],
    [gp + '/task/requests/generation/result', 'PATCH'], [tp, 'POST'], [tp + '/task', 'PATCH'], [cp + '/id', 'DELETE'],
    [cp + '/id/publish', 'POST'], [cp + '/id/approve', 'POST'], ['/admin/clients/status', 'PATCH'],
    ['https://remote.invalid', 'GET'], ['//remote.invalid', 'GET'], [cp + '/%2e%2e/publish', 'POST'], [cp + '#fragment', 'GET']]) {
    assert.throws(() => assertRequestTarget(path, method));
  }
});

test('mutations are explicit execute-only options and unknown arguments fail closed', () => {
  assert.deepEqual(parseOptions([]), { execute: false, fixtures: false, audit: false });
  assert.deepEqual(parseOptions(['--execute']), { execute: true, fixtures: false, audit: false });
  assert.deepEqual(parseOptions(['--execute', '--enable-fixture-mutations', '--enable-audit-fault']), { execute: true, fixtures: true, audit: true });
  for (const args of [['--enable-audit-fault'], ['--enable-fixture-mutations'], ['--execute', '--plan'], ['--execute', '--execute'], ['--url=https://remote.invalid']]) {
    assert.throws(() => parseOptions(args));
  }
});

test('all mandatory checks must run before PASS and failure cannot be overwritten', () => {
  const evidence = makeEvidence(); assert.equal(evidence.result().status, 'NOT_RUN');
  for (const name of required.filter(x => x !== 'audit-fault')) evidence.set(name, 'PASS');
  assert.equal(evidence.result().status, 'NOT_RUN');
  evidence.set('audit-fault', 'PASS'); assert.equal(evidence.result().status, 'PASS');
  evidence.set('source-unchanged', 'FAIL'); evidence.set('source-unchanged', 'PASS'); assert.equal(evidence.result().status, 'FAIL');
});

test('artifact schema refuses credentials, response bodies, SQL errors and nonnumeric counts', () => {
  const evidence = makeEvidence();
  evidence.set('synthetic-read', 'PASS', { cid: 'synthetic-cid', recordId: 'synthetic-parent', campaignId: 'synthetic-draft', version: 2, counts: { rows: 1 } });
  for (const key of ['password', 'cookie', 'token', 'headers', 'body', 'sourceText', 'error', 'sql', 'memberId', 'workspaceId']) {
    assert.throws(() => evidence.set('rejected', 'FAIL', { [key]: 'sensitive' }));
  }
  for (const meta of [{ cid: 'with spaces' }, { counts: { value: 'secret' } }, { counts: { value: -1 } }, { version: 0 }]) {
    assert.throws(() => evidence.set('rejected', 'FAIL', meta));
  }
});

function savedDetail() {
  return { generation: { id: 'generation', recordId: 'parent', status: 'succeeded', runId: 'original-run', resultRevision: 2, promptVersion: 'itrade-marketing-copy/v1' },
    versions: [2, 1].map(revision => ({ revision, text: 'saved synthetic version ' + revision, runId: 'original-run', promptVersion: 'itrade-marketing-copy/v1' })) };
}
test('source selector uses a real saved older version, refusing unsaved or mismatched lineage', () => {
  assert.equal(selectSavedVersion(savedDetail()).revision, 1);
  for (const detail of [{ ...savedDetail(), versions: [] }, { ...savedDetail(), generation: { ...savedDetail().generation, status: 'queued' } },
    { ...savedDetail(), generation: { ...savedDetail().generation, id: undefined } },
    { ...savedDetail(), versions: [{ ...savedDetail().versions[0], runId: 'foreign-run' }] },
    { ...savedDetail(), versions: [{ ...savedDetail().versions[0], revision: 3 }] },
    { ...savedDetail(), versions: [{ ...savedDetail().versions[0], text: ' ' }] }]) assert.throws(() => selectSavedVersion(detail));
});

test('detail comparisons preserve source tuple, source text, template and draft status', () => {
  const source = { enterpriseId: 'enterprise', taskId: 'parent', generationId: 'generation', resultRevision: 1, sourceTaskRevision: 1, text: 'saved source' };
  const detail = { campaign: { ...source, id: 'draft', status: 'draft', synthetic: true, revision: 2 }, template: templates[1], sourceText: source.text };
  assertDetail(detail, source, templates[1], 2);
  for (const patch of [{ status: 'published' }, { taskId: 'foreign' }, { generationId: 'foreign' }, { resultRevision: 2 }, { sourceTaskRevision: 2 }, { synthetic: false }]) {
    assert.throws(() => assertDetail({ ...detail, campaign: { ...detail.campaign, ...patch } }, source, templates[1], 2));
  }
  assert.throws(() => assertDetail({ ...detail, sourceText: 'changed' }, source, templates[1], 2));
});

test('original audit uses trusted parent and actual actor/method; early rejections never claim a parent', () => {
  const scope = { enterpriseId: 'enterprise', projectId: 'project', workspaceId: 'workspace', memberId: 'member' };
  const request = { cid: 'cid', method: 'PATCH', actual: 200 };
  const expected = { action: 'marketing-task.campaign-update', trust: 'parent', recordId: 'parent', campaignId: 'campaign' };
  const row = { module: 'ai-itrade-business', action: expected.action, method: 'PATCH', status: 'success', resource_type: 'marketing-task',
    resource_id: 'parent', user_id: 'member', workspace_id: 'workspace', before_data: null, after_data: null,
    request_summary: { correlationId: 'cid', projectId: 'project', enterpriseId: 'enterprise' } };
  assert.equal(auditMatches(row, expected, request, scope), true);
  for (const patch of [{ resource_id: 'campaign' }, { user_id: 'membership-uuid' }, { method: 'GET' }, { workspace_id: 'membership-uuid' },
    { before_data: { text: 'private' } }, { request_summary: { ...row.request_summary, body: 'private' } }]) {
    assert.equal(auditMatches({ ...row, ...patch }, expected, request, scope), false);
  }
  const denied = { ...row, status: 'failed', resource_id: 'campaign' };
  assert.equal(auditMatches(denied, { ...expected, trust: 'untrusted' }, { ...request, actual: 401 }, scope), true);
  assert.equal(auditMatches({ ...denied, resource_id: 'parent' }, { ...expected, trust: 'untrusted' }, { ...request, actual: 401 }, scope), false);
  assert.equal(auditMatches({ ...denied, resource_id: null }, { ...expected, trust: 'collection' }, { ...request, actual: 403 }, scope), true);
});

test('plan works with filesystem permission restricted to this directory and no private state access', () => {
  const directory = fileURLToPath(new URL('.', import.meta.url)), main = fileURLToPath(new URL('./main.mjs', import.meta.url));
  const child = spawnSync(process.execPath, ['--permission', '--allow-fs-read=' + directory, main, '--plan'], { encoding: 'utf8', timeout: 10000 });
  assert.equal(child.status, 0, 'Plan must not need private config, node_modules, child processes, network or database');
  const result = JSON.parse(child.stdout); assert.equal(result.status, 'NOT_RUN'); assert.equal(result.checks.length, required.length);
});
