// Coordinator-only synthetic history preparation through the original document owner.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
assert.deepEqual(process.argv.slice(2), ['--execute']);
const { createB9TestHttp } = await import('./b9-test-http.mjs');
const h = await createB9TestHttp();
const ref = JSON.parse(readFileSync(resolve(h.directory, 'B9-analysis-reference.json'), 'utf8'));
assert.equal(ref.instanceId, h.owner.instanceId); assert.equal(ref.projectId, h.projectId);
const slot = ref.slots[0]; await h.login(slot.member);
const path = '/client/plugins/ai-itrade/trade-documents/' + slot.recordId;
let { data: source } = await h.client(slot.member, 'history_source', path + '?enterpriseId=' + slot.enterpriseId, 200);
assert.equal(source.synthetic, true); assert.equal(source.id, slot.recordId);
if (source.revision === slot.sourceRevision) {
  const body = { enterpriseId: slot.enterpriseId, expectedRevision: source.revision, step: source.step, draft: { ...source.draft,
    fields: [...source.draft.fields, { id: 'b9-history-note', label: '合成历史复核说明', value: 'B9保留原分析源版本并追加人工版本', provenance: 'manual' }] } };
  source = (await h.client(slot.member, 'history_append', path, 200, { method: 'PATCH', body })).data;
}
assert.ok(source.revision > slot.sourceRevision);
const analysis = (await h.client(slot.member, 'historical_analysis', path + '/analyses/' + slot.analysisId + '?enterpriseId=' + slot.enterpriseId, 200)).data;
assert.equal(analysis.analysis.sourceIsCurrent, false); assert.equal(analysis.analysis.sourceRevision, slot.sourceRevision);
h.persist('B9-history-source.json', { status: 'PASS', recordId: slot.recordId, sourceRevision: slot.sourceRevision,
  currentRevision: source.revision, analysisId: slot.analysisId, newModelRequests: 0, requests: h.requests });
console.log(JSON.stringify({ status: 'PASS', currentRevision: source.revision, sourceRevision: slot.sourceRevision, newModelRequests: 0 }));
