// Root only: original synthetic business writers/assignment owner, real scoped title search.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createB9TestHttp } from './b9-test-http.mjs';
assert.deepEqual(process.argv.slice(2), ['--execute']);
const h = await createB9TestHttp(), a = h.fixture.enterprises[0], b = h.fixture.enterprises[1];
const base = '/client/ai-itrade/business-search', business = '/client/plugins/ai-itrade';
const marker = 'B18_' + randomUUID().replaceAll('-', '').slice(0, 12), checks = [], counts = [];
let stage = 'ready', seq = 0, assigned = false, parent;
const pass = name => checks.push({ name, status: 'PASS', evidence: 'LIVE_HTTP' });
const query = (kind, q, extra = {}) => base + '?' + new URLSearchParams({ enterpriseId: a.id, kind, q, ...extra });
const search = async (actor, kind, q, extra = {}, expected = 200) =>
  (await h.client(actor, 'search_' + (++seq), query(kind, q, extra), expected)).data;
async function compare(actor, kind, q, pageSize = 1) {
  const normalized = q.normalize('NFKC').trim();
  const detail = kind === 'marketing-task' ? 'ai_itrade_marketing_task' : 'ai_itrade_trade_document';
  const rows = (await h.sql(`SELECT r.id,r.title,d.revision FROM ai_itrade_scoped_record r JOIN ${detail} d ON d.record_id=r.id
    WHERE r.project_id=$1 AND r.enterprise_id=$2 AND r.kind=$3 AND r.status='active' AND r.synthetic=true
      AND ($4::boolean OR r.owner_member_id=$5 OR EXISTS (SELECT 1 FROM ai_itrade_record_assignment x
        WHERE x.project_id=r.project_id AND x.enterprise_id=r.enterprise_id AND x.record_id=r.id AND x.member_id=$5))
      AND strpos(lower(r.title),lower($6))>0 ORDER BY d.updated_at DESC,r.id DESC`,
  [h.projectId, a.id, kind, actor !== 2, h.actor(actor).id, normalized])).rows;
  const actual = []; let page = 1, total = 0;
  do {
    const result = await search(actor, kind, q, { page: String(page), pageSize: String(pageSize) });
    assert.equal(result.page, page); assert.equal(result.pageSize, pageSize); assert.equal(result.total, rows.length);
    result.items.forEach(item => {
      assert.deepEqual(Object.keys(item).sort(), ['enterpriseId', 'id', 'kind', 'revision', 'synthetic', 'title', 'updatedAt'].sort());
      assert.equal(item.enterpriseId, a.id); assert.equal(item.kind, kind); assert.equal(item.synthetic, true);
    });
    actual.push(...result.items); total = result.total; page++;
    assert.ok(page < 50, 'Bounded acceptance paging');
  } while (actual.length < total);
  assert.deepEqual(actual.map(x => [x.id, x.title, x.revision]), rows.map(x => [x.id, x.title, x.revision]));
  counts.push({ actor, kind, query: normalized, total, independentSqlMatched: true });
  return actual;
}
async function currentAssignment() {
  return (await h.client(0, 'collab_' + (++seq), business + '/marketing-tasks/' + parent.id + '/collaboration?enterpriseId=' + a.id, 200)).data;
}
try {
  await h.anonymous('ready', '/ready', 200);
  for (const actor of [0, 1, 2]) await h.login(actor);
  await h.anonymous('search_anonymous', query('marketing-task', marker), 401);
  await h.client(1, 'search_cross_enterprise', query('marketing-task', marker, { enterpriseId: b.id }), 403);
  stage = 'original-records';
  const product = marker + " %_\\' 中文";
  for (const actor of [0, 2]) {
    const task = (await h.client(actor, 'create_' + actor, business + '/marketing-tasks', 201, { method: 'POST', body: {
      enterpriseId: a.id, draft: { enterpriseId: a.id, product, markets: ['东南亚'], countries: ['越南'], languages: ['英语'], goal: '获取潜在客户询盘' }, step: 1,
    } })).data;
    if (actor === 0) parent = task;
  }
  assert.ok(parent); pass('original-writers-save-two-distinct-owner-tasks');
  stage = 'literal-pagination';
  assert.equal((await compare(0, 'marketing-task', marker)).length, 2);
  assert.equal((await compare(2, 'marketing-task', marker)).length, 1);
  for (const q of [product, '  ' + marker + '  ', " %_\\' 中文", marker.replace('B18', 'Ｂ１８')])
    await compare(0, 'marketing-task', q);
  await compare(0, 'trade-document', 'B17');
  assert.equal((await search(0, 'marketing-task', marker, { page: '10000', pageSize: '1' })).items.length, 0);
  assert.equal((await search(0, 'trade-document', 'missing_' + marker)).total, 0);
  for (const q of ['', ' '.repeat(5), 'x'.repeat(81)]) await search(0, 'marketing-task', q, {}, 400);
  await search(0, 'other', marker, {}, 400);
  await search(0, 'marketing-task', marker, { workspaceId: a.workspaceId }, 400);
  await search(0, 'marketing-task', marker, { pageSize: '51' }, 400);
  await search(0, 'marketing-task', marker, { page: '10001' }, 400);
  pass('literal-percent-underscore-quote-backslash-unicode-and-count-page-sql-alignment');
  stage = 'assignment-and-revocation';
  const original = business + '/marketing-tasks/' + parent.id + '?enterpriseId=' + a.id;
  await h.client(2, 'before_original', original, 403);
  const current = await currentAssignment();
  await h.client(0, 'assign_original_owner', business + '/marketing-tasks/' + parent.id + '/collaboration/members/' + h.actor(2).id,
    200, { method: 'PUT', body: { enterpriseId: a.id, expectedRevision: current.revision } }); assigned = true;
  assert.equal((await compare(2, 'marketing-task', marker)).length, 2);
  assert.equal((await h.client(2, 'assigned_original', original, 200)).data.id, parent.id);
  const changed = await currentAssignment();
  await h.client(0, 'revoke_original_owner', business + '/marketing-tasks/' + parent.id + '/collaboration/members/' + h.actor(2).id,
    200, { method: 'DELETE', body: { enterpriseId: a.id, expectedRevision: changed.revision } }); assigned = false;
  assert.equal((await compare(2, 'marketing-task', marker)).length, 1);
  await h.client(2, 'revoked_original', original, 403);
  pass('ordinary-user-own-assigned-and-next-request-revocation-original-detail');
  stage = 'relogin-and-audit';
  await h.login(0, true); assert.equal((await compare(0, 'marketing-task', marker)).length, 2);
  const cids = h.requests.filter(x => /^search_/.test(x.name) && x.status === 200).map(x => x.correlationId);
  const audits = (await h.sql("SELECT id,action,resource_type FROM audit_log WHERE module='ai-itrade-business' AND request_summary->>'correlationId'=ANY($1::text[])", [cids])).rows;
  assert.equal(audits.length, cids.length); pass('relogin-current-scope-and-original-correlation-audit');
  writeFileSync(resolve(h.root, '.artifacts/itrade-test/B18-search-http.json'), JSON.stringify({ status: 'PASS', checks, counts, parentId: parent.id, requests: h.requests, modelRequests: 0 }, null, 2));
  console.log(JSON.stringify({ status: 'PASS', checks: checks.length, requests: h.requests.length, modelRequests: 0 }));
} catch (error) {
  writeFileSync(resolve(h.root, '.artifacts/itrade-test/B18-search-http-failure.json'), JSON.stringify({ status: 'FAIL', stage, reason: error.message, checks, counts, requests: h.requests }, null, 2));
  console.error(JSON.stringify({ status: 'FAIL', stage, reason: error.message })); process.exitCode = 1;
} finally {
  if (assigned && parent) {
    const current = await currentAssignment();
    await h.client(0, 'cleanup_assignment', business + '/marketing-tasks/' + parent.id + '/collaboration/members/' + h.actor(2).id,
      200, { method: 'DELETE', body: { enterpriseId: a.id, expectedRevision: current.revision } });
  }
}
