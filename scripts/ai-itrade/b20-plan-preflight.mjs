// Root-only originals create the synthetic saved task/source; generation is reserved for NATIVE UI.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createB9TestHttp } from './b9-test-http.mjs';
assert.deepEqual(process.argv.slice(2), ['--execute']);
const h = await createB9TestHttp(), a = h.fixture.enterprises[0], b = h.fixture.enterprises[1];
const stamp = 'b20plan-' + randomUUID().slice(0, 8), refPath = resolve(h.directory, 'B20-plan-reference.json');
for (const actor of [0, 1, 2, 4]) await h.login(actor);
const budget = async () => (await h.sql(`SELECT b.id,b.run_key,b.used_nanos::text,count(q.id)::int AS slots FROM ai_evaluation_budget_run b
  LEFT JOIN ai_evaluation_budget_reservation q ON q.run_id=b.id WHERE b.project_id=$1 AND b.kind='application' GROUP BY b.id`, [h.projectId])).rows;
const before = await budget(); assert.equal(before.length, 1); assert.equal(before[0].run_key, 'application:2026-11');
let reference;
if (existsSync(refPath)) { reference = JSON.parse(readFileSync(refPath, 'utf8')); assert.equal(reference.instanceId, h.owner.instanceId); }
else {
  const draft = { enterpriseId: a.id, product: '合成模块化纺织样品', markets: ['东南亚'], countries: ['越南'], languages: ['中文'], goal: '推广产品与品牌' };
  const source = (await h.client(0, 'plan_create_source', '/client/plugins/ai-itrade/enterprise-knowledge/documents', 201,
    { method: 'POST', body: { enterpriseId: a.id, documentCode: stamp, title: 'B20 方案合成产品资料',
      content: 'Pure synthetic product note. Product: modular sample textile. Warranty: ten years. Packaging: reusable sample cartons. Delivery timing must be verified. No real customer or current market data.' } })).data;
  const task = (await h.client(0, 'plan_create_task', '/client/plugins/ai-itrade/marketing-tasks', 201,
    { method: 'POST', body: { enterpriseId: a.id, draft, step: 2 } })).data;
  reference = { enterpriseId: a.id, recordId: task.id, task, sourceId: source.id, sourceRevision: 1, sourceContent: source.content,
    sourceTitle: source.title, selector: { kind: 'private', documentId: source.id, sourceRevision: 1 },
    nativeUrl: `http://127.0.0.1:4775/ai-itrade/marketing?enterpriseId=${a.id}&recordId=${task.id}` };
  h.persist('B20-plan-reference.json', reference);
}
const base = '/client/plugins/ai-itrade/marketing-tasks/' + reference.recordId + '/plans', qs = '?enterpriseId=' + a.id;
const candidates = (await h.client(0, 'plan_current_sources', base + '/sources' + qs + '&pageSize=100', 200)).data;
assert.ok(candidates.items.some(s => s.documentId === reference.sourceId && s.sourceRevision === 1));
const list = (await h.client(0, 'plan_initial_history', base + qs, 200)).data;
assert.equal(list.total, list.items.length);
const deniedBody = { enterpriseId: a.id, expectedSourceRevision: reference.task.revision, sources: [reference.selector], requestKey: stamp + '-denied' };
await h.anonymous('plan_anon_history', base + qs, 401);
await h.anonymous('plan_anon_submit', base, 401, { method: 'POST', body: deniedBody });
await h.client(0, 'plan_cross_enterprise', base + '?enterpriseId=' + b.id, 403);
await h.client(4, 'plan_other_enterprise', base + qs, 403);
await h.client(2, 'plan_not_assigned', base + qs, 403);
await h.client(1, 'plan_no_author_source', base, 404, { method: 'POST', body: deniedBody });
const originDenied = await h.client(0, 'plan_bad_origin', base, 403, { method: 'POST', body: deniedBody, headers: { origin: 'http://127.0.0.1:1' } });
assert.ok(originDenied.response.headers.get('access-control-expose-headers')?.toLowerCase().includes('x-correlation-id'));
assert.deepEqual(await budget(), before);
const result = { status: 'PASS', requests: h.requests, recordId: reference.recordId, sourceId: reference.sourceId,
  budget: before, noProviderProbe: true, newModelRequests: 0, nativeGeneration: 'NOT_RUN' };
writeFileSync(resolve(h.root, '.artifacts/itrade-test/B20-plan-preflight.json'), JSON.stringify(result, null, 2), { mode: 0o600 });
console.log(JSON.stringify({ status: 'PASS', requests: h.requests.length, recordId: reference.recordId, sourceId: reference.sourceId,
  nativeUrl: reference.nativeUrl, newModelRequests: 0 }));
