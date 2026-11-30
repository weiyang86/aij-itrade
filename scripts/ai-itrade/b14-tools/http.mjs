// ROOT ONLY: import/plan never reads env, authenticates, opens a socket or imports bindings.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHttpPayloadValidator, repository } from './contracts.mjs';

const shared = '/client/plugins/ai-itrade/shared-knowledge-questions';
const sharing = '/client/plugins/ai-itrade/knowledge-sharing';
const knowledge = '/client/plugins/ai-itrade/enterprise-knowledge';
const trade = '/client/plugins/ai-itrade/trade-documents';
const cases = [];
function add(group, id, actor, method, route, statuses, requirement, extra = {}) {
  cases.push(Object.freeze({ group, id, actor, method, route, statuses: Object.freeze(statuses), requirement, ...extra }));
}
// Ordered real workflows. Root supplies only real IDs, request bodies and success expectations.
add('shared', 'shared-sources', 'ordinary', 'GET', shared + '/sources', [200], 'Actual nonempty SharingPage + enterprise-A source');
add('shared', 'shared-page2', 'ordinary', 'GET', shared + '/sources', [200], 'Page 2 empty items; preserve actual total/page/pageSize');
add('shared', 'shared-author-history', 'author', 'GET', shared + '/questions', [200], 'Only author own existing questions');
add('shared', 'shared-reviewer-history', 'reviewer', 'GET', shared + '/questions', [200], 'Reviewer role does not confer another author question visibility');
add('shared', 'shared-detail', 'author', 'GET', shared + '/questions/:questionId', [200], 'Existing exact original Run/Trace, no new inference');
add('shared', 'shared-source', 'author', 'GET', shared + '/questions/:questionId/source', [200], 'Actual client original validator checks digest + UTF16 locations');
add('shared', 'shared-export', 'author', 'GET', shared + '/questions/:questionId/export', [200], 'Actual client export validator + original fence delivery');
for (const [id, actor, route, statuses] of [
  ['shared-cross-enterprise', 'enterpriseB', shared + '/questions/:questionId', [403, 404]],
  ['shared-other-author', 'reviewer', shared + '/questions/:questionId', [404]],
  ['shared-no-permission', 'noPermission', shared + '/sources', [403]],
  ['shared-anonymous', 'anonymous', shared + '/sources', [401]],
  ['shared-query-only-export', 'queryOnly', shared + '/questions/:questionId/export', [403]],
]) add('shared', id, actor, 'GET', route, statuses, 'Real rejection; no answer/source/download bytes');
add('shared', 'shared-query-only-execute', 'queryOnly', 'POST', shared + '/questions', [403], 'query permission alone cannot invoke original AI execute');
add('shared', 'shared-query-only-operate', 'queryOnly', 'PATCH', knowledge + '/documents/:documentId', [403], 'query does not grant original document operate');
add('shared', 'shared-replace', 'author', 'POST', sharing + '/requests/:requestId/publish', [201], 'Publish actual independently approved V2; preserve original V1 question reference');
for (const phase of ['replace', 'withdraw']) {
  if (phase === 'withdraw') add('shared', 'shared-withdraw', 'author', 'POST', sharing + '/requests/:requestId/withdraw', [201], 'Withdraw current published V2, retain old immutable source');
  add('shared', `shared-${phase}-history`, 'author', 'GET', shared + '/questions', [200], 'History excludes invalid selected-source question IDs, not merely an empty fabricated page');
  for (const [suffix, route] of [['detail', shared + '/questions/:questionId'], ['source', shared + '/questions/:questionId/source'],
    ['export', shared + '/questions/:questionId/export'], ['plugin-generic', knowledge + '/questions/:questionId'],
    ['owner-generic', '/client/ai/knowledge/questions/:questionId'],
    ['plugin-citation', knowledge + '/questions/:questionId/citations/:documentId'],
    ['owner-citation', '/client/ai/knowledge/questions/:questionId/citations/:documentId']]) {
    add('shared', `shared-${phase}-${suffix}`, 'author', 'GET', route, [403, 404, 409, 410], 'Old question after actual lifecycle mutation must not leak through this route');
  }
}
add('pdf', 'pdf-text', 'author', 'POST', knowledge + '/documents/import', [], 'NOT_FROZEN until B actual contract: text fixture, saved text/checksum/original version');
add('pdf', 'pdf-utf16-pages', 'author', 'GET', knowledge + '/documents/:documentId/source', [], 'NOT_FROZEN until B actual contract: non-BMP UTF16 start/end slice and page number');
for (const id of ['damaged', 'no-text', 'over-limit']) add('pdf', `pdf-${id}`, 'author', 'POST', knowledge + '/documents/import', [], 'NOT_FROZEN until B actual contract: reject actual B fixture; original document/version count unchanged');
add('pdf', 'pdf-cross-enterprise', 'enterpriseB', 'GET', knowledge + '/documents/:documentId/source', [403, 404], 'Independent enterprise source isolation');
add('pdf', 'pdf-fileasset', 'ordinary', 'GET', '/client/files/:fileId', [403, 404], 'PDF source access does not confer FileAsset ownership/download');
add('trade', 'trade-before-assign', 'collaborator', 'GET', trade + '/:recordId', [403, 404], 'Not owner, no assignment, existing synthetic document');
add('trade', 'trade-members', 'manager', 'GET', trade + '/:recordId/collaboration/members', [200], 'Nonpaginated members from actual controller; not self/owner/cross-enterprise');
add('trade', 'trade-read-revision', 'manager', 'GET', trade + '/:recordId/collaboration', [200], 'Original assignment-set SHA revision, distinct from document integer revision');
add('trade', 'trade-assign', 'manager', 'PUT', trade + '/:recordId/collaboration/members/:memberId', [200], 'Expected actual server revision; only real selected member assigned');
add('trade', 'trade-after-assign', 'collaborator', 'GET', trade + '/:recordId', [200], 'Same real member can now read original parent');
add('trade', 'trade-write', 'collaborator', 'PATCH', trade + '/:recordId', [200], 'Original operation permission separately granted in root fixture; no inherited owner identity');
add('trade', 'trade-analysis', 'collaborator', 'GET', trade + '/:recordId/analyses/:analysisId', [200], 'Existing original analysis only; no paid model request');
add('trade', 'trade-report', 'collaborator', 'GET', trade + '/:recordId/reports/:reportId', [200], 'Existing original report revalidates current parent');
add('trade', 'trade-export', 'collaborator', 'GET', trade + '/:recordId/reports/:reportId/export', [200], 'Independent export grant; actual JSON download bytes + safe attachment', { download: true });
add('trade', 'trade-fileasset-independent', 'collaborator', 'GET', trade + '/:recordId/file', [404], 'Assignment plus export permission still does not grant original FileAsset; FILE_UNAVAILABLE');
add('trade', 'trade-raw-fileasset-independent', 'collaborator', 'GET', '/client/files/:fileId', [403, 404], 'Original file owner route independently denies');
for (const [id, actor, method, route, statuses] of [
  ['trade-cross-enterprise', 'enterpriseB', 'GET', trade + '/:recordId/collaboration', [403, 404]],
  ['trade-ordinary-assign', 'ordinary', 'PUT', trade + '/:recordId/collaboration/members/:memberId', [403]],
  ['trade-no-permission', 'noPermission', 'GET', trade + '/:recordId/collaboration', [403]],
  ['trade-anonymous', 'anonymous', 'GET', trade + '/:recordId/collaboration', [401]],
  ['trade-query-only-write', 'queryOnly', 'PATCH', trade + '/:recordId', [403]],
  ['trade-query-only-export', 'queryOnly', 'GET', trade + '/:recordId/reports/:reportId/export', [403]],
]) add('trade', id, actor, method, route, statuses, 'Explicit permission and scope denial despite existing parent');
add('trade', 'trade-revoke', 'manager', 'DELETE', trade + '/:recordId/collaboration/members/:memberId', [200], 'Use current server assignment-set revision; revoke exact collaborator');
for (const [suffix, method, route] of [['read', 'GET', trade + '/:recordId'], ['write', 'PATCH', trade + '/:recordId'],
  ['analysis', 'GET', trade + '/:recordId/analyses/:analysisId'], ['report', 'GET', trade + '/:recordId/reports/:reportId'],
  ['export', 'GET', trade + '/:recordId/reports/:reportId/export'], ['file', 'GET', trade + '/:recordId/file']]) {
  add('trade', 'trade-revoked-' + suffix, 'collaborator', method, route, [403, 404], 'Same session loses original parent and all derived access immediately after revoke');
}
export const httpCases = Object.freeze(cases);
export function httpPlan(group = 'all') {
  assert.ok(['all', 'shared', 'pdf', 'trade'].includes(group));
  return { status: 'NOT_RUN', kind: 'HTTP_PLAN_ONLY', requests: 0, modelRequests: 0,
    reason: 'Root explicit --execute plus real transport, fixtures, original permission/audit/ledger evidence required',
    cases: httpCases.filter(c => group === 'all' || c.group === group) };
}

/** Adapt only an ALREADY CREATED root B9 helper and its already logged-in sessions.
 * Calling this factory is pure. The helper's private configuration/DB guard stays root-owned.
 * Core file/citation errors have their own safe envelopes; use actual raw transport there.
 */
export function createB9Request(h, actorIndexes, coreRequest) {
  assert.equal(typeof h?.client, 'function'); assert.equal(typeof h?.anonymous, 'function');
  return async spec => {
    if (spec.path.startsWith('/client/files/') || spec.path.startsWith('/client/ai/knowledge/')) {
      assert.equal(typeof coreRequest, 'function', 'Original core route requires root raw Response transport');
      const response = await coreRequest(spec); assert.ok(response instanceof Response); return response;
    }
    const options = { method: spec.method, body: spec.body, headers: spec.headers, bytes: spec.bytes };
    if (spec.actor !== 'anonymous') assert.ok(Number.isInteger(actorIndexes[spec.actor]), 'Missing real B9 actor index: ' + spec.actor);
    const result = spec.actor === 'anonymous'
      ? await h.anonymous(spec.id.replaceAll('-', '_'), spec.path, spec.expected, options)
      : await h.client(actorIndexes[spec.actor], spec.id.replaceAll('-', '_'), spec.path, spec.expected, options);
    return { ...result, validatedBy: 'b9-test-http/v1' };
  };
}
function matches(route, path) {
  const pathname = path.split('?')[0], pattern = route.split('/').map(part => part.startsWith(':') ? '[A-Za-z0-9_-]+'
    : part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('/');
  return new RegExp('^' + pattern + '$').test(pathname);
}
async function normalize(raw, correlationId, status, path) {
  // Root may inject raw fetch Response OR the existing B9 helper, which already asserts
  // safe errors/envelope/CID/cache before consuming the stream. Never reconstruct a Response.
  if (raw instanceof Response) {
    const response = raw, buffer = Buffer.from(await response.arrayBuffer());
    assert.ok(buffer.length <= 2 ** 20, 'Response limit');
    if (status >= 400 || !response.headers.get('content-disposition')) {
      assert.match(response.headers.get('content-type') ?? '', /^application\/json(?:;|$)/);
      const envelope = JSON.parse(buffer.toString('utf8'));
      if (status >= 400) {
        assert.equal(envelope.success, false); assert.equal(envelope.data, null);
        if (path.startsWith('/client/plugins/ai-itrade/')) assert.equal(envelope.error?.correlationId, correlationId);
        else assert.deepEqual(Object.keys(envelope).sort(), ['data', 'message', 'success']);
      } else assert.equal(envelope.success, true);
      return { response, data: envelope.data, correlationId, buffer };
    }
    return { response, correlationId, buffer };
  }
  assert.equal(raw?.validatedBy, 'b9-test-http/v1', 'Consumed responses require the actual B9 helper validation');
  assert.equal(raw.correlationId, correlationId); return raw;
}

/** No authentication emulation. Bindings are root code, imported ONLY behind --execute.
 * Real root request must call the actual transport with this case's exact status/actor.
 * A port test can exercise mechanics but ALWAYS returns PORT_TEST_ONLY.
 */
export async function executeHttp({ bindings, group = 'all', mode = 'port-test' }) {
  const selected = httpPlan(group).cases, missing = [];
  for (const key of ['request', 'resolveCase', 'verifyIdentity', 'verifyPermissions', 'verifyAudit', 'verifyLedger']) if (typeof bindings?.[key] !== 'function') missing.push(key);
  for (const c of selected) if (!bindings?.caseIds?.includes(c.id)) missing.push(c.id);
  if (selected.some(c => c.group === 'pdf') && !bindings?.pdfContract?.producerSource) missing.push('B actual pdfContract.producerSource');
  for (const c of selected.filter(c => c.group === 'pdf' && !c.statuses.length)) {
    if (!bindings?.pdfContract?.cases?.[c.id]?.statuses?.length) missing.push('B exact route/status contract: ' + c.id);
  }
  if (selected.some(c => c.group === 'pdf') && typeof bindings?.pdfContract?.validatePayload !== 'function') missing.push('B actual pdfContract.validatePayload');
  if (missing.length) return { status: 'NOT_RUN', kind: 'HTTP_PREFLIGHT', requests: 0, missing };
  assert.ok(['port-test', 'real-http'].includes(mode));
  if (mode === 'real-http') {
    assert.equal(bindings.transport, 'real-http');
    assert.ok(bindings.sourceSha && bindings.fixtureProvenance, 'Root running source SHA and guarded synthetic fixture provenance required');
    const base = new URL(bindings.apiBaseUrl);
    assert.equal(base.protocol, 'http:'); assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname), 'Only original local test API');
    assert.equal(base.username + base.password + base.search + base.hash, '');
  }
  function realResponse(raw, path) {
    if (mode !== 'real-http') return;
    const response = raw instanceof Response ? raw : raw?.response;
    assert.ok(response instanceof Response, 'Actual fetch Response required');
    assert.equal(response.url, new URL(bindings.apiBaseUrl.replace(/\/$/, '') + path).href,
      'Constructed/redirected Response cannot be real HTTP evidence');
    assert.equal(response.redirected, false);
  }
  let validatePayload;
  if (mode === 'real-http') {
    try {
      validatePayload = createHttpPayloadValidator({ root: bindings.repositoryRoot ?? repository,
        includeShared: selected.some(c => c.group === 'shared'), includeTrade: selected.some(c => c.group === 'trade') });
    } catch {
      return { status: 'NOT_RUN', kind: 'HTTP_PREFLIGHT', requests: 0, missing: ['Actual integrated A/C frontend consumer modules/dependencies'] };
    }
  }
  const actors = [...new Set(selected.map(c => c.actor).filter(a => a !== 'anonymous'))];
  // Root must resolve existing real sessions through /client/auth/me, never synthesize login.
  const identity = await bindings.verifyIdentity({ actors });
  assert.equal(identity?.status, 'PASS');
  const ids = actors.map(a => identity.actors?.[a]?.memberId);
  assert.ok(ids.every(id => typeof id === 'string' && id));
  for (const actor of actors) assert.ok(typeof identity.actors[actor].enterpriseId === 'string' && identity.actors[actor].enterpriseId);
  if (actors.includes('author') && actors.includes('reviewer')) assert.notEqual(identity.actors.author.memberId, identity.actors.reviewer.memberId);
  assert.notEqual(identity.actors.enterpriseB?.enterpriseId, identity.actors[actors.includes('author') ? 'author' : 'manager']?.enterpriseId);
  const permissions = await bindings.verifyPermissions({ actors, cases: selected });
  assert.equal(permissions?.status, 'PASS'); assert.equal(permissions.queryOnlyNoExecuteOperateExport, true);
  const ledgerBefore = await bindings.verifyLedger({ phase: 'before' }); assert.ok(ledgerBefore?.snapshot);
  const rows = [], identityRequests = [], context = new Map(), invocation = 'b14_' + randomUUID().replaceAll('-', '');
  try {
    // No fixture can replace successful authentication: confirm each current session through
    // the actual original /me endpoint before testing business success or rejection.
    for (const actor of actors) {
      const correlationId = invocation + '_identity_' + actor;
      const raw = await bindings.request({ actor, id: 'identity-' + actor, method: 'GET', path: '/client/auth/me', expected: 200, correlationId });
      realResponse(raw, '/client/auth/me');
      const actualCid = raw instanceof Response ? correlationId : raw.correlationId;
      assert.ok(actualCid && !identityRequests.some(r => r.correlationId === actualCid));
      const result = await normalize(raw, actualCid, 200, '/client/auth/me');
      assert.equal(result.response.status, 200); assert.equal(result.response.headers.get('x-correlation-id'), actualCid);
      assert.equal(result.data.id, identity.actors[actor].memberId, 'Real /me identity mismatch: ' + actor);
      identityRequests.push({ actor, correlationId: actualCid, status: 200 });
    }
    for (const c of selected) {
      // Dynamic body/revision comes from preceding actual HTTP results in context.
      const spec = await bindings.resolveCase(c, context);
      const statuses = c.statuses.length ? c.statuses : bindings.pdfContract.cases[c.id].statuses;
      assert.ok(spec && statuses.includes(spec.expected), 'Bind one exact documented status: ' + c.id);
      assert.ok(spec.expected < 500, 'An unavailable service never proves a business rejection');
      assert.ok(matches(c.route, spec.path), 'Unexpected route: ' + c.id);
      assert.equal(typeof spec.assertResult, 'function', 'Missing meaningful response/side effect assertion: ' + c.id);
      if (!['GET', 'HEAD'].includes(c.method)) assert.ok(spec.body !== undefined, 'Root actual DTO body required: ' + c.id);
      const correlationId = invocation + '_' + c.id.replaceAll('-', '_');
      const raw = await bindings.request({ ...spec, actor: c.actor, method: c.method, id: c.id, correlationId, bytes: c.download || spec.bytes });
      realResponse(raw, spec.path);
      // B9 helper uses its own invocation CID; root resolver may declare that exact ID.
      const actualCid = raw instanceof Response ? correlationId : raw.correlationId;
      assert.ok(typeof actualCid === 'string' && actualCid.length > 0 && ![...rows, ...identityRequests].some(r => r.correlationId === actualCid));
      const result = await normalize(raw, actualCid, spec.expected, spec.path);
      assert.equal(result.response.status, spec.expected, c.id);
      assert.equal(result.response.headers.get('x-correlation-id'), actualCid, c.id);
      if (spec.path.startsWith('/client/plugins/ai-itrade/')) assert.match(result.response.headers.get('cache-control') ?? '', /private.*no-store/);
      if (spec.expected >= 400) {
        assert.equal(result.data, null, c.id); assert.equal(result.response.headers.get('content-disposition'), null);
      }
      if (c.download && spec.expected < 400) {
        assert.match(result.response.headers.get('content-disposition') ?? '', /^attachment;/);
        assert.equal(result.response.headers.get('x-content-type-options'), 'nosniff');
        assert.ok(result.buffer instanceof Uint8Array && result.buffer.length > 0);
      }
      if (validatePayload) assert.equal(await validatePayload({ case: c, spec, result, context, identity }), true);
      if (c.group === 'pdf') assert.equal(await bindings.pdfContract.validatePayload({ case: c, spec, result, context, identity }), true);
      assert.equal(await spec.assertResult(result, context), true, 'Root actual response assertion failed: ' + c.id);
      // Audit query is read-only against ORIGINAL AuditLog, scoped by THIS CID/actor/project.
      const audit = await bindings.verifyAudit({ case: c, correlationId: actualCid, status: spec.expected, identity });
      assert.equal(audit?.status, 'PASS'); assert.equal(audit.originalOwner, true);
      assert.equal(audit.correlationId, actualCid); assert.ok(Array.isArray(audit.ids) && audit.ids.length > 0);
      rows.push({ id: c.id, actor: c.actor, status: spec.expected, correlationId: actualCid, auditIds: audit.ids, pass: true });
      context.set(c.id, result);
    }
    const after = await bindings.verifyLedger({ phase: 'after', before: ledgerBefore.snapshot });
    assert.equal(after?.status, 'PASS'); assert.equal(after.newModelRequests, 0, 'This read/rejection/replay suite never authorizes new paid requests');
    return { status: mode === 'real-http' ? 'PASS' : 'PORT_TEST_ONLY', kind: mode === 'real-http' ? 'REAL_HTTP' : 'PORT_TEST_ONLY',
      sourceSha: bindings.sourceSha, requests: rows.length + identityRequests.length, cases: rows.length, modelRequests: 0, identityRequests, rows };
  } catch (error) {
    return { status: 'FAIL', kind: mode === 'real-http' ? 'REAL_HTTP' : 'PORT_TEST_ONLY', requests: rows.length + identityRequests.length,
      failedCase: identityRequests.length < actors.length ? 'identity-' + actors[identityRequests.length] : selected[rows.length]?.id, reason: error.message, identityRequests, rows };
  }
}

export async function main(args) {
  let group = 'all', bindingsPath, execute = false;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--execute') execute = true;
    else if (args[i] === '--bindings' && args[i + 1]) bindingsPath = resolve(args[++i]);
    else if (args[i] === '--group' && args[i + 1]) group = args[++i];
    else throw new Error('Usage: http.mjs [--group all|shared|pdf|trade] [--execute --bindings ROOT_MODULE]');
  }
  if (!execute) { console.log(JSON.stringify(httpPlan(group), null, 2)); return 0; }
  assert.ok(bindingsPath, '--execute requires root-owned --bindings module');
  const { createBindings } = await import(pathToFileURL(bindingsPath).href);
  assert.equal(typeof createBindings, 'function');
  const result = await executeHttp({ bindings: await createBindings(), group, mode: 'real-http' });
  console.log(JSON.stringify(result, null, 2)); return result.status === 'PASS' ? 0 : result.status === 'NOT_RUN' ? 2 : 1;
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) process.exitCode = await main(process.argv.slice(2));
