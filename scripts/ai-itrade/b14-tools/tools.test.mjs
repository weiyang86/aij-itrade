// These exercise tool refusal/reporting mechanics with a port substitute, NEVER real HTTP.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { executeHttp, httpPlan } from './http.mjs';

function portBindings(patch = {}) {
  let requests = 0;
  const bindings = {
    caseIds: httpPlan('trade').cases.map(c => c.id),
    verifyIdentity: async ({ actors }) => ({ status: 'PASS', actors: Object.fromEntries(actors.map(a => [a,
      { memberId: 'PORT_TEST_' + a, enterpriseId: a === 'enterpriseB' ? 'B' : 'A' }])) }),
    verifyPermissions: async () => ({ status: 'PASS', queryOnlyNoExecuteOperateExport: true }),
    verifyLedger: async ({ phase }) => phase === 'before' ? { snapshot: 'PORT_TEST_SNAPSHOT' } : { status: 'PASS', newModelRequests: 0 },
    resolveCase: async c => ({ path: c.route.replace(/:[A-Za-z]+/g, 'port-test-id'), expected: c.statuses[0],
      body: c.method === 'GET' ? undefined : {}, assertResult: async () => true }),
    request: async spec => {
      requests++;
      const headers = { 'x-correlation-id': spec.correlationId, 'cache-control': 'private, no-store', 'content-type': 'application/json' };
      if (spec.id === 'trade-export') Object.assign(headers, { 'content-disposition': 'attachment; filename="port-test.json"', 'x-content-type-options': 'nosniff' });
      return new Response(JSON.stringify({ success: spec.expected < 400, data: spec.path === '/client/auth/me'
        ? { id: 'PORT_TEST_' + spec.actor } : spec.expected < 400 ? {} : null,
        ...(spec.expected >= 400 ? spec.path.startsWith('/client/plugins/')
          ? { error: { correlationId: spec.correlationId } } : { message: 'PORT_TEST_REJECTION' } : {}) }), { status: spec.expected, headers });
    },
    verifyAudit: async ({ correlationId }) => ({ status: 'PASS', originalOwner: true, correlationId, ids: ['PORT_TEST_ONLY'] }),
    ...patch,
  };
  return { bindings, count: () => requests };
}

test('module import and HTTP dry plan cannot import root bindings or start transport', () => {
  const moduleUrl = new URL('./http.mjs', import.meta.url).href;
  const contractUrl = new URL('./contracts.mjs', import.meta.url).href;
  const source = `globalThis.fetch=()=>{throw Error('UNEXPECTED_NETWORK')}; await import(${JSON.stringify(moduleUrl)}); await import(${JSON.stringify(contractUrl)});`;
  const imported = spawnSync(process.execPath, ['--input-type=module', '--eval', source], { encoding: 'utf8', env: {} });
  assert.equal(imported.status, 0, imported.stderr); assert.equal(imported.stdout, '');
  const dry = spawnSync(process.execPath, [fileURLToPath(new URL('./http.mjs', import.meta.url)), '--bindings', '/B14_MUST_NOT_BE_IMPORTED.mjs'], { encoding: 'utf8', env: {} });
  assert.equal(dry.status, 0, dry.stderr);
  const plan = JSON.parse(dry.stdout); assert.equal(plan.status, 'NOT_RUN'); assert.equal(plan.requests, 0);
  assert.ok(plan.cases.some(c => c.id === 'shared-withdraw-owner-citation'));
  assert.ok(plan.cases.some(c => c.id === 'trade-revoked-export'));
  assert.ok(plan.cases.filter(c => c.group === 'pdf' && c.id.startsWith('pdf-')).some(c => c.statuses.length === 0));
});

test('explicit execute without bindings fails before transport', () => {
  const result = spawnSync(process.execPath, [fileURLToPath(new URL('./http.mjs', import.meta.url)), '--execute'], { encoding: 'utf8', env: {} });
  assert.notEqual(result.status, 0); assert.match(result.stderr, /requires root-owned/);
});

test('missing a single required case or evidence hook returns NOT_RUN before identity/HTTP', async () => {
  const { bindings, count } = portBindings({ verifyIdentity: () => { throw new Error('MUST_NOT_AUTHENTICATE'); } });
  bindings.caseIds = bindings.caseIds.slice(1);
  const result = await executeHttp({ bindings, group: 'trade' });
  assert.equal(result.status, 'NOT_RUN'); assert.ok(result.missing.includes('trade-before-assign')); assert.equal(count(), 0);
  delete bindings.verifyAudit;
  assert.ok((await executeHttp({ bindings, group: 'trade' })).missing.includes('verifyAudit'));
});

test('a complete simulated workflow stays PORT_TEST_ONLY and cannot be promoted by missing real provenance', async () => {
  const { bindings, count } = portBindings();
  const result = await executeHttp({ bindings, group: 'trade' });
  assert.equal(result.status, 'PORT_TEST_ONLY', result.reason); assert.equal(result.kind, 'PORT_TEST_ONLY');
  assert.equal(result.cases, httpPlan('trade').cases.length); assert.equal(count(), result.requests);
  await assert.rejects(executeHttp({ bindings, group: 'trade', mode: 'real-http' }));
  // A caller cannot relabel new Response() as actual HTTP by adding provenance strings.
  Object.assign(bindings, { transport: 'real-http', apiBaseUrl: 'http://127.0.0.1:4776/api', sourceSha: 'PORT_TEST', fixtureProvenance: 'PORT_TEST' });
  const fakeHttp = await executeHttp({ bindings, group: 'trade', mode: 'real-http' });
  assert.equal(fakeHttp.status, 'FAIL'); assert.match(fakeHttp.reason, /cannot be real HTTP evidence/);
});

test('wrong CID, status, original audit or model ledger cannot pass even with a permissive response assertion', async () => {
  for (const change of [
    { request: async () => new Response(JSON.stringify({ success: false, data: null, error: { correlationId: 'wrong' } }), { status: 404 }) },
    { request: async spec => new Response(JSON.stringify({ success: true, data: {} }), { status: 200, headers: { 'x-correlation-id': spec.correlationId } }) },
    { verifyAudit: async ({ correlationId }) => ({ status: 'PASS', originalOwner: false, correlationId, ids: ['OTHER_OWNER'] }) },
    { verifyLedger: async ({ phase }) => phase === 'before' ? { snapshot: 'test' } : { status: 'PASS', newModelRequests: 1 } },
  ]) {
    const { bindings } = portBindings(change);
    const result = await executeHttp({ bindings, group: 'trade' }); assert.equal(result.status, 'FAIL');
  }
});

test('unexpected route is refused before dispatch and absent B contracts remain NOT_RUN', async () => {
  const { bindings, count } = portBindings({ resolveCase: async () => ({ path: '/client/files/secret/download', expected: 404, assertResult: async () => true }) });
  const result = await executeHttp({ bindings, group: 'trade' });
  assert.equal(result.status, 'FAIL'); assert.match(result.reason, /Unexpected route/); assert.equal(count(), result.identityRequests.length);
  const pdf = await executeHttp({ bindings: { ...bindings, caseIds: httpPlan('pdf').cases.map(c => c.id) }, group: 'pdf' });
  assert.equal(pdf.status, 'NOT_RUN'); assert.ok(pdf.missing.some(v => v.startsWith('B actual')));
});
