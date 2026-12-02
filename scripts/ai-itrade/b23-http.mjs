// Original guarded local fixture. Reads only; no new grants, paid requests or status changes.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { createB9TestHttp } from './b9-test-http.mjs';
assert.deepEqual(process.argv.slice(2), ['--read-only']);
const h = await createB9TestHttp(); await h.login(0); await h.login(5);
const enterpriseId = h.fixture.enterprises[0].id, base = '/client/plugins/ai-itrade';
const contextPath = base + '/enterprise-context?enterpriseId=' + enterpriseId;
const context = (await h.client(0, 'context', contextPath, 200)).data;
const nav = context.host.navigationItems;
for (const [id, href] of [['dashboard','/ai-itrade'],['analysis','/ai-itrade/analysis'],['rag','/ai-itrade/rag'],['lakehouse','/ai-itrade/lakehouse'],['communication','/ai-itrade/communication']]) {
  assert.ok(nav.some(item => item.id === id && item.href === href), id);
}
const q = { enterpriseId, days:'30', v:'2' }, query = new URLSearchParams(q);
const overview = (await h.client(0, 'overview', base + '/business-overview?' + query, 200)).data;
const metrics = [];
for (const metric of overview.metrics) {
  if (metric.value === null) { metrics.push({id:metric.id, unavailable:true}); continue; }
  const parameters = new URLSearchParams({...q,asOf:overview.asOf,page:'1',pageSize:'20'});
  const detail = (await h.client(0, 'metric_' + metric.id.replaceAll('-','_'), base + '/business-overview/' + metric.id + '?' + parameters, 200)).data;
  assert.equal(detail.total, metric.value); assert.equal(detail.metricId, metric.id);
  assert.equal(detail.asOf, overview.asOf); assert.ok(detail.items.length <= Math.min(20, detail.total));
  metrics.push({id:metric.id, overview:metric.value, accessibleTotal:detail.total, loaded:detail.items.length});
}
const paths = [contextPath, base + '/business-overview?' + query,
  base + '/industry-catalog/batches?enterpriseId=' + enterpriseId + '&page=1',
  base + '/indexed-knowledge-questions/indexes?enterpriseId=' + enterpriseId + '&page=1&pageSize=20',
  base + '/leads?enterpriseId=' + enterpriseId + '&page=1&pageSize=20'];
for (const [i,path] of paths.entries()) { await h.anonymous('anon_' + i,path,401); await h.client(5,'foreign_' + i,path,[403,404]); }
const leadPage = (await h.client(0,'leads',paths.at(-1),200)).data; assert.ok(leadPage.items.length);
const lead = leadPage.items[0];
const leadPath = base + '/leads/' + lead.id + '?enterpriseId=' + enterpriseId;
const detail = (await h.client(0,'lead_detail',leadPath,200)).data;
assert.equal(detail.lead.id,lead.id); assert.equal(detail.lead.enterpriseId,enterpriseId);
await h.client(5,'foreign_lead',leadPath,[403,404]);
const indexes = (await h.client(0,'indexes',paths[3],200)).data;
const history = (await h.client(0,'question_history',base + '/indexed-knowledge-questions/questions?enterpriseId=' + enterpriseId + '&page=1&pageSize=20',200)).data;
const result = {status:'PASS',at:new Date().toISOString(),actualOriginalHttp:true, currentAuthorizedNavigation:nav.map(item=>({id:item.id,href:item.href})),metrics,
  sameAsOf:overview.asOf,lead:{id:lead.id,revision:detail.lead.revision,historyCount:detail.changes.length},
  indexes:indexes.total,questionHistory:history.total,requests:h.requests, newModelRequests:0,newGrants:0,privateCredentialsReported:false};
writeFileSync('.artifacts/itrade-test/B23-http.json',JSON.stringify(result,null,2),{mode:0o600});
console.log(JSON.stringify({status:result.status,requests:h.requests.length,metrics,anonymousAndForeignScope:5,newModelRequests:0,newGrants:0}));
