import assert from 'node:assert/strict';

export const apiUrl = 'http://127.0.0.1:4776/api';
export const webUrl = 'http://127.0.0.1:4775';
export const campaignsPath = '/client/plugins/ai-itrade/campaigns';
export const tasksPath = '/client/plugins/ai-itrade/marketing-tasks';
export const generationsPath = '/client/plugins/ai-itrade/marketing-generation';
export const artifactName = '.artifacts/itrade-test/B8-campaigns-http.json';
export const required = Object.freeze([
  'target', 'fixtures', 'saved-sources', 'create', 'idempotency', 'list-detail', 'update-history',
  'cross-enterprise', 'cross-user', 'user-grants', 'wrong-source', 'unsaved-source', 'strict-dto',
  'origin', 'assignment', 'revoked-grants', 'inactive-membership', 'relogin', 'persisted-versions', 'rejection-no-writes',
  'source-unchanged', 'no-model-runs', 'audit-fault', 'original-audit', 'cleanup',
]);
export const templates = Object.freeze([
  Object.freeze({ heading: '合成活动草稿一', body: '人工编写的合成验收文本，仅用于私有草稿。', ctaText: '了解合成产品' }),
  Object.freeze({ heading: '合成活动草稿二', body: '人工保存第二版合成文本，不包含链接或表单。', ctaText: '联系合成团队' }),
]);
export const query = id => '?enterpriseId=' + encodeURIComponent(id);
export const idPattern = /^[A-Za-z0-9_-]{1,128}$/;
export const cookiePattern = /^ai_itrade_test_client_session=[A-Za-z0-9._~%-]{1,4096}$/;

export function parseOptions(args) {
  const allowed = new Set(['--execute', '--plan', '--enable-fixture-mutations', '--enable-audit-fault']);
  assert.ok(args.every(x => allowed.has(x)) && new Set(args).size === args.length, 'Invalid options');
  assert.ok(!(args.includes('--plan') && args.includes('--execute')), 'Choose plan or execute');
  assert.ok(args.includes('--execute') || args.every(x => x === '--plan'), 'Mutation flags require execute');
  return { execute: args.includes('--execute'), fixtures: args.includes('--enable-fixture-mutations'), audit: args.includes('--enable-audit-fault') };
}

export function assertTargets(values, profile) {
  assert.equal(values.NEXT_PUBLIC_API_URL, apiUrl); assert.equal(values.WEB_URL, webUrl);
  assert.equal(values.COOKIE_PREFIX, 'ai_itrade_test'); assert.equal(values.PROJECT_ID, 'ai-itrade');
  assert.equal(values.APP_ENV, 'test'); assert.equal(values.RUNTIME_PROFILE, 'project');
  assert.equal(profile.port, 55440); assert.equal(profile.database, 'ai_itrade_test'); assert.equal(profile.user, 'ai_itrade_test');
  assert.equal(profile.container, 'ai-itrade-test-postgres'); assert.equal(profile.volume, 'ai-itrade-test-postgres-data');
}

// A second fence keeps a future scenario from invoking generation/refresh/save or any publishing API.
export function assertRequestTarget(target, method = 'GET') {
  assert.ok(typeof target === 'string' && target.startsWith('/') && !target.startsWith('//') && !/[\\#\s]/.test(target));
  const url = new URL(apiUrl + target);
  assert.equal(url.origin, 'http://127.0.0.1:4776');
  const path = url.pathname.slice('/api'.length);
  const id = '[A-Za-z0-9_-]{1,128}';
  const valid = path === campaignsPath ? ['GET', 'POST'].includes(method)
    : new RegExp('^' + campaignsPath + '/' + id + '$').test(path) ? ['GET', 'PATCH'].includes(method)
    : new RegExp('^' + campaignsPath + '/' + id + '/versions$').test(path) ? method === 'GET'
    : path === tasksPath || new RegExp('^' + tasksPath + '/' + id + '(?:/versions)?$').test(path) ? method === 'GET'
    : new RegExp('^' + generationsPath + '/' + id + '(?:/requests/' + id + ')?$').test(path) ? method === 'GET'
    : ['/client/auth/login', '/client/auth/logout'].includes(path) ? method === 'POST'
    : path === '/client/auth/me' && method === 'GET';
  assert.ok(valid, 'HTTP operation outside draft acceptance scope');
  return url.href;
}

export function selectSavedVersion(detail) {
  assert.equal(detail?.generation?.status, 'succeeded');
  for (const key of ['id', 'recordId', 'runId']) assert.ok(typeof detail.generation[key] === 'string' && idPattern.test(detail.generation[key]));
  assert.ok(Number.isInteger(detail.generation.resultRevision) && detail.generation.resultRevision > 0);
  assert.equal(detail.generation.promptVersion, 'itrade-marketing-copy/v1');
  assert.ok(Array.isArray(detail.versions));
  const versions = detail.versions.filter(v => Number.isInteger(v.revision) && v.revision > 0 && v.revision <= 1000
    && v.revision <= detail.generation.resultRevision && v.runId === detail.generation.runId
    && v.promptVersion === detail.generation.promptVersion && typeof v.text === 'string' && v.text.trim() && v.text.length <= 20000);
  assert.ok(versions.length, 'A real saved result version is required');
  // Explicitly prefer the oldest saved version. This also exercises selection after subsequent edits.
  return versions.sort((a, b) => a.revision - b.revision)[0];
}

export function assertDetail(detail, source, template, revision) {
  assert.equal(detail.campaign.enterpriseId, source.enterpriseId);
  assert.equal(detail.campaign.taskId, source.taskId); assert.equal(detail.campaign.generationId, source.generationId);
  assert.equal(detail.campaign.resultRevision, source.resultRevision); assert.equal(detail.campaign.sourceTaskRevision, source.sourceTaskRevision);
  assert.equal(detail.sourceText, source.text); assert.equal(detail.campaign.status, 'draft');
  assert.equal(detail.campaign.synthetic, true); assert.equal(detail.campaign.revision, revision);
  assert.deepEqual(detail.template, template);
}

export function auditMatches(row, expected, request, scope) {
  if (!row || row.module !== 'ai-itrade-business' || row.action !== expected.action || row.method !== request.method
    || row.status !== (request.actual < 400 ? 'success' : 'failed') || row.resource_type !== 'marketing-task'
    || row.request_summary?.correlationId !== request.cid || row.before_data !== null || row.after_data !== null
    || !Object.keys(row.request_summary).every(key => ['correlationId', 'enterpriseId', 'projectId', 'campaignId'].includes(key))) return false;
  if (expected.trust === 'parent' && row.resource_id !== expected.recordId) return false;
  if (expected.trust === 'collection' && row.resource_id !== null) return false;
  if (expected.trust === 'untrusted' && row.resource_id !== null && row.resource_id !== expected.campaignId) return false;
  if (request.actual < 400) {
    if (row.user_id !== scope.memberId) return false;
    if (row.request_summary.enterpriseId !== scope.enterpriseId || row.request_summary.projectId !== scope.projectId || row.workspace_id !== scope.workspaceId) return false;
  }
  return true;
}

export function makeEvidence() {
  const checks = required.map(name => ({ name, status: 'NOT_RUN' }));
  function set(name, status, meta = {}) {
    assert.match(name, /^[a-z0-9-]{1,110}$/); assert.ok(['PASS', 'FAIL', 'NOT_RUN'].includes(status));
    const row = { name, status };
    for (const [key, value] of Object.entries(meta)) {
      assert.ok(['cid', 'recordId', 'campaignId', 'version', 'counts'].includes(key), 'Unsafe evidence key');
      if (key === 'counts') {
        assert.ok(value && typeof value === 'object' && !Array.isArray(value));
        for (const [label, count] of Object.entries(value)) {
          assert.match(label, /^[a-zA-Z][a-zA-Z0-9]{0,40}$/); assert.ok(Number.isSafeInteger(count) && count >= 0);
        }
      } else if (key === 'version') assert.ok(Number.isInteger(value) && value > 0 && value <= 1000);
      else assert.ok(typeof value === 'string' && idPattern.test(value));
      row[key] = value;
    }
    const index = checks.findIndex(x => x.name === name);
    // A later cleanup/readback must never erase a recorded failure.
    if (index < 0) checks.push(row);
    else if (checks[index].status !== 'FAIL') checks[index] = row;
  }
  return { set, result: () => ({ status: checks.some(x => x.status === 'FAIL') ? 'FAIL'
    : checks.some(x => x.status === 'NOT_RUN') ? 'NOT_RUN' : 'PASS', checks: structuredClone(checks) }) };
}
