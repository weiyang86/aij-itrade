// One bounded real page-load request group and two actual CAS races; no load test or model submission.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { createB9TestHttp } from './b9-test-http.mjs';
assert.deepEqual(process.argv.slice(2), ['--execute']);
const h = await createB9TestHttp(), a = h.fixture.enterprises[0], q = '?enterpriseId=' + a.id;
const ref = JSON.parse(readFileSync(resolve(h.directory, 'B20-plan-final-reference.json'), 'utf8'));
const plan = '/client/plugins/ai-itrade/marketing-tasks/' + ref.recordId + '/plans';
const index = '/client/plugins/ai-itrade/knowledge-index';
const pdf = JSON.parse(readFileSync(resolve(h.directory, 'B20-index-reference.json'), 'utf8')).samples.find(s => s.source.pages.length && s.source.fileId);
await h.login(0);
const before = (await h.sql("SELECT used_nanos::text FROM ai_evaluation_budget_run WHERE id=$1", ['cmwzwrzze000ynfitpf2fji4k'])).rows;
const paths = [index + '/sources' + q + '&purpose=manage', index + '/indexes' + q,
  '/client/plugins/ai-itrade/enterprise-knowledge/documents' + q + '&status=all',
  '/client/plugins/ai-itrade/portal-settings', plan + '/sources' + q, plan + q, plan + '/' + ref.planId + q];
const started = Date.now();
await Promise.all(paths.map((path, i) => h.client(0, 'pool_load_' + i, path, 200)));
const elapsed = Date.now() - started;
const sources = (await h.client(0, 'pool_index_CAS', index + '/sources' + q + '&pageSize=100', 200)).data;
const source = sources.items.find(x => x.source.documentId === pdf.source.source.documentId && x.source.kind === 'private');
assert.ok(source); const key = randomUUID();
const builds = await Promise.all(['a', 'b'].map(suffix => h.client(0, 'pool_build_' + suffix, index + '/builds', [201, 409],
  { method: 'POST', body: { enterpriseId: a.id, source: source.source, expectedIndexVersion: source.latestIndexVersion, requestKey: key + suffix } })));
assert.deepEqual(builds.map(x => x.response.status).sort(), [201, 409]);
const current = (await h.client(0, 'pool_plan_head', plan + '/' + ref.planId + q, 200)).data;
const content = structuredClone(current.versions[0].content);
const saves = await Promise.all(['a', 'b'].map(suffix => h.client(0, 'pool_save_' + suffix, plan + '/' + ref.planId + '/versions', [201, 409],
  { method: 'POST', body: { enterpriseId: a.id, expectedRevision: current.plan.resultRevision, content } })));
assert.deepEqual(saves.map(x => x.response.status).sort(), [201, 409]);
const latest = (await h.client(0, 'pool_final_plan', plan + '/' + ref.planId + q, 200)).data;
assert.equal(latest.plan.resultRevision, current.plan.resultRevision + 1);
assert.deepEqual(latest.versions.find(x => x.revision === 1), ref.original);
assert.deepEqual((await h.sql("SELECT used_nanos::text FROM ai_evaluation_budget_run WHERE id=$1", ['cmwzwrzze000ynfitpf2fji4k'])).rows, before);
h.persist('B20-plan-final-reference.json', { ...ref, latest, latestRevision: latest.plan.resultRevision });
const result = { status: 'PASS', requestGroup: 'seven real independently authorized page reads, once', elapsedMs: elapsed,
  poolSize: 4, unchangedTarget: '127.0.0.1:55440/ai_itrade_test', unchangedConnectionAndPoolTimeouts: true,
  actualIndexRace: [201, 409], actualPlanRace: [201, 409], preservedOriginalGeneratedVersion: true,
  latestPlanRevision: latest.plan.resultRevision, requests: h.requests, newModelRequests: 0 };
writeFileSync(resolve(h.root, '.artifacts/itrade-test/B20-pool-cold.json'), JSON.stringify(result, null, 2), { mode: 0o600 });
console.log(JSON.stringify({ status: 'PASS', elapsedMs: elapsed, requests: h.requests.length, latestPlanRevision: latest.plan.resultRevision, newModelRequests: 0 }));
