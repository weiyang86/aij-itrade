// Root-only original protected reads. No provider or business mutation is performed here.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createB9TestHttp } from './b9-test-http.mjs';
assert.deepEqual(process.argv.slice(2), ['--read-only']);
const h = await createB9TestHttp(), a = h.fixture.enterprises[0], b = h.fixture.enterprises[1];
await h.login(0); await h.login(1); await h.login(2); await h.login(4);
const prefix = '/client/plugins/ai-itrade/indexed-knowledge-questions';
let sequence = 0;
const get = (path, expected = 200, actor = 0) => h.client(actor, 'b21_pre_' + (++sequence), path, expected).then(r => r.data);
const indexes = await get(prefix + '/indexes?enterpriseId=' + a.id + '&pageSize=100');
assert.ok(indexes.items.length); assert.equal(indexes.total, indexes.items.length);
await h.anonymous('b21_pre_anon', prefix + '/indexes?enterpriseId=' + a.id, 401);
await get(prefix + '/indexes?enterpriseId=' + b.id, 403); await get(prefix + '/indexes?enterpriseId=' + a.id, 403, 4);
const old = JSON.parse(readFileSync(resolve(h.directory, 'B20-plan-success-reference.json'), 'utf8'));
const recordId = old.recordId, planId = old.planId, taskBase = '/client/plugins/ai-itrade/marketing-tasks/' + recordId;
const plan = await get(taskBase + '/plans/' + planId + '?enterpriseId=' + a.id);
const task = await get(taskBase + '?enterpriseId=' + a.id);
const linked = await get(taskBase + '/plan-generations?enterpriseId=' + a.id);
assert.deepEqual(linked.items, []); assert.equal(linked.total, 0);
await h.anonymous('b21_pre_copy_anon', taskBase + '/plan-generations?enterpriseId=' + a.id, 401);
const version = plan.versions.find(v => v.revision === plan.plan.resultRevision); assert.ok(version);
const sourceIndexes = indexes.items.map(i => ({ id: i.id, source: i.source, title: i.title, version: i.indexVersion }));
const reference = { status: 'PREFLIGHT_PASS', projectId: h.projectId, enterpriseId: a.id, workspaceId: a.workspaceId, enterpriseB: b.id,
  indexes: sourceIndexes, recordId, planId, planRevision: version.revision, sourceRevision: plan.plan.sourceRevision,
  plan, task, originalUnlinkedGenerationCount: (await get('/client/plugins/ai-itrade/marketing-generation/' + recordId + '?enterpriseId=' + a.id)).total };
writeFileSync(resolve(h.root, '.artifacts/itrade-test/B21-reference.json'), JSON.stringify(reference, null, 2), { mode: 0o600 });
const result = { status: 'PASS', checks: 'Original source/index/task/plan and empty new generation reads + actual rejections', requests: h.requests,
  indexCount: indexes.total, privateCount: indexes.items.filter(i => i.source.kind === 'private').length,
  sharedCount: indexes.items.filter(i => i.source.kind === 'shared').length, newModelRequests: 0 };
writeFileSync(resolve(h.root, '.artifacts/itrade-test/B21-preflight.json'), JSON.stringify(result, null, 2), { mode: 0o600 });
console.log(JSON.stringify({ status: result.status, requests: result.requests.length, indexes: sourceIndexes, planRevision: version.revision, newModelRequests: 0 }));
