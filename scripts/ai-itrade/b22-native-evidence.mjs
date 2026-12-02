// Root-only read checks on the original session and APIs. No inference or grants.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { browser } from './b22-browser-tools.mjs';
import { directory, root } from './test-config.mjs';
assert.deepEqual(process.argv.slice(2), ['--read-only']);
const read = name => JSON.parse(readFileSync(resolve(root, '.artifacts/itrade-test', name), 'utf8'));
const pages = JSON.parse(readFileSync(resolve(directory, 'B22-native-pages.json'), 'utf8'));
const b = browser(pages.acceptance), ref = read('B21-reference.json'), copy = read('B22-native-copy.json');
const path = '/client/plugins/ai-itrade/marketing-tasks/' + copy.planBinding.recordId + '/plan-generations/' + copy.generationId;
const request = (suffix, credentials = 'include') => b.evaluate(`(async()=>{const r=await fetch(${JSON.stringify('http://127.0.0.1:4776/api' + path + suffix)},{credentials:${JSON.stringify(credentials)},cache:'no-store'});return {status:r.status,cid:r.headers.get('x-correlation-id'),type:r.headers.get('content-type'),body:await r.json()}})()`);
const anonymous = request('?enterpriseId=' + ref.enterpriseId, 'omit'); assert.equal(anonymous.status, 401); assert.equal(anonymous.body.data, null);
const cross = request('?enterpriseId=' + ref.enterpriseB); assert.ok([403, 404].includes(cross.status)); assert.equal(cross.body.data, null);
const exported = request('/versions/2/export?enterpriseId=' + ref.enterpriseId);
assert.equal(exported.status, 200); assert.ok(exported.type.includes('application/json'));
assert.equal(exported.body.data.version.revision, 2);
const serialized = JSON.stringify(exported.body.data); assert.ok(serialized.includes('B22 人工审阅'));
const parts = ['B22-native-login.json', 'B22-native-copy.json', 'B22-native-campaign.json', 'B22-native-read.json'];
for (const file of parts) assert.equal(read(file).status, 'PASS', file);
const result = { status: 'PASS', at: new Date().toISOString(), evidence: parts,
  sourceScope: 'Actual compiled Web with original isolated TEST API and synthetic accounts; remote server NOT_RUN',
  actualReadDenials: { anonymous: anonymous.status, crossEnterprise: cross.status, noDeniedPayload: true },
  selectedVersionExport: { status: exported.status, revision: 2, contentType: exported.type,
    sha256: createHash('sha256').update(serialized).digest('hex'), actualEditedText: true },
  originalIndependentReview: 'Pending only; unchanged server denial evidence reused from B11/B21, not a new approval test',
  originalAuthorizationEvidence: ['B21-http.json', 'B21-native.json'], newModelRequestsByThisTool: 0 };
writeFileSync(resolve(root, '.artifacts/itrade-test/B22-native.json'), JSON.stringify(result, null, 2), { mode: 0o600 });
console.log(JSON.stringify(result));
