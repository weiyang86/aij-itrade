// Root only: actual original API projections. No model, permissions or database mutation.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { createB9TestHttp } from './b9-test-http.mjs';
assert.deepEqual(process.argv.slice(2), ['--read-only']);
const h = await createB9TestHttp(); await h.login(0);
const enterpriseId = h.fixture.enterprises[0].id;
const read = async (name, path) => (await h.client(0, name, path, 200)).data;
const context = await read('b23_context', '/client/plugins/ai-itrade/enterprise-context?enterpriseId=' + encodeURIComponent(enterpriseId));
const overview = await read('b23_overview', '/client/plugins/ai-itrade/business-overview?' + new URLSearchParams({enterpriseId, days:'30',v:'2'}));
const details = await read('b23_details', '/client/plugins/ai-itrade/business-overview/marketing-tasks?' + new URLSearchParams({enterpriseId, days:'30',v:'2',asOf:overview.asOf,page:'1',pageSize:'20'}));
const catalog = await read('b23_catalog', '/client/plugins/ai-itrade/industry-catalog/batches?' + new URLSearchParams({enterpriseId,page:'1'}));
const result = { sourceSha:'844e37664f6b07e97098935a62abb9c4f9120227', at:new Date().toISOString(), serverProduced:true,
  context, overview, details, catalog, sourcePaths:h.requests.map(r=>({path:r.path,status:r.status,correlationId:r.correlationId})) };
writeFileSync('/tmp/B23-producer-samples.json',JSON.stringify(result,null,2),{mode:0o600});
writeFileSync('.artifacts/itrade-test/B23-producer-samples.json',JSON.stringify(result,null,2),{mode:0o600});
console.log(JSON.stringify({status:'PASS', actualProducerSamples:4, sample:'/tmp/B23-producer-samples.json', secretsReported:false}));
