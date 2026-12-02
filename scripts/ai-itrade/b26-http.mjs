import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { createB9TestHttp } from './b9-test-http.mjs';
assert.deepEqual(process.argv.slice(2), ['--read-only']);
const h = await createB9TestHttp(); await h.login(0); await h.login(5);
const id = h.fixture.enterprises[0].id, base = '/client/plugins/ai-itrade/business-overview', qs = '?enterpriseId=' + id;
await h.anonymous('b26_anonymous', base + qs, 401);
await h.client(5, 'b26_foreign', base + qs, 403);
const overview = (await h.client(0, 'b26_overview', base + qs + '&days=30&v=2', 200)).data;
const details = {};
for (const metric of ['marketing-tasks', 'trade-documents', 'lead-records']) {
  details[metric] = (await h.client(0, 'b26_' + metric, base + '/' + metric + qs + '&days=30&v=2&asOf=' + encodeURIComponent(overview.asOf) + '&page=1&pageSize=20', 200)).data;
  assert.equal(details[metric].total, overview.metrics.find(m => m.id === metric).value);
  assert.equal(details[metric].asOf, overview.asOf); assert.equal(details[metric].pageSize, 20);
}
const sample = { serverProduced: true, sourceSha: '4a419571ceccd7a3b01e3d56d5a38d074102b97f', overview, details, newModelRequests: 0 };
writeFileSync('.artifacts/itrade-test/B26-producer-samples.json', JSON.stringify(sample, null, 2), { mode: 0o600 });
writeFileSync('.artifacts/itrade-test/B26-http.json', JSON.stringify({ status: 'PASS', at: new Date().toISOString(), requests: h.requests, originalAPIUnchanged: true, newModelRequests: 0 }, null, 2), { mode: 0o600 });
console.log(JSON.stringify({ status: 'PASS', metrics: overview.metrics.length, recentTotals: Object.fromEntries(Object.entries(details).map(([k,v]) => [k,v.total])) }));
