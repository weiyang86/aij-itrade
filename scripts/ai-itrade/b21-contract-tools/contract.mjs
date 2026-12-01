import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadSources } from './sources.mjs';
import { runAuditExportContract, runOriginalAuditContract } from './audit.mjs';

const wire = v => JSON.parse(JSON.stringify(v));

/** Actual producer DTO/service/projection and UI adapters. No independent successful fixtures. */
export async function runContract({ sourceRoot = process.cwd(), auditRoot } = {}) {
  const s = loadSources(sourceRoot, { auditRoot }), checks = [];
  const a = await s.indexedProducer.serializedContractSample(), m = s.indexedModel;
  assert.deepEqual(m.page(a.indexes, 1, m.index, i => i.id), a.indexes);
  assert.deepEqual(m.page(a.history, 1, m.summary, i => i.question.id), a.history);
  assert.deepEqual(m.page(a.indexPage2, 2, m.index, i => i.id), a.indexPage2);
  const service = s.indexedProducer.sampleService({
    async listIndexes(_c, p) { return { ...p, total: 0, items: [] }; },
    async listQuestions(_c, p) { return { ...p, total: 0, items: [] }; },
  });
  for (const operation of ['indexes', 'list']) {
    const empty = wire(await service[operation](s.indexedProducer.sampleRequest(), { enterpriseId: s.indexedProducer.sampleEnterpriseId }));
    assert.deepEqual(m.page(empty, 1, operation === 'indexes' ? m.index : m.summary, i => i.id), empty);
    assert.equal(empty.total, 0);
  }
  const detail = m.question(a.detail, a.detail.question.id);
  assert.deepEqual(detail, a.detail);
  assert.deepEqual(m.citation(a.citation, detail, a.citation.chunk.id), a.citation);
  for (const patch of [q => { q.inputChunks[0].content += 'x'; }, q => { q.inputChunks[0].source.sourceRevision++; },
    q => { q.question.citations[0].locations[0].text = 'forged'; }, q => { q.question.citations[0].excerpt = 'forged'; },
    q => { q.inputChunks.push(wire(q.inputChunks[0])); }, q => { q.mode = 'vector'; }]) {
    const bad = wire(a.detail); patch(bad); assert.throws(() => m.question(bad));
    assert.throws(() => s.indexedProjection.projectQuestion(bad));
  }
  checks.push('actual-indexed-producer-empty-nonempty-page2-detail-UTF16-input-and-citation-subset');
  const b = wire(s.generationProducer.PLAN_GENERATION_DETAIL_SAMPLE), gen = b.generation;
  const task = { id: gen.recordId, enterpriseId: gen.enterpriseId };
  assert.deepEqual(s.generationModel.validatePlanGenerationBinding(b.planBinding, gen, task), b.planBinding);
  const plan = s.planProducer.MARKETING_PLAN_DETAIL_SAMPLE;
  assert.equal(s.generationModel.matchesSelection(b.planBinding, { plan: plan.plan, version: plan.versions[0] }), true);
  for (const patch of [{ generationId: 'foreign' }, { recordId: 'foreign' }, { enterpriseId: 'foreign' },
    { sourceRevision: gen.sourceRevision + 1 }, { sources: [] }, { inputMode: 'alternate-runtime' }, { requestDigest: null }]) {
    assert.throws(() => s.generationModel.validatePlanGenerationBinding({ ...b.planBinding, ...patch }, gen, task));
  }
  const page = wire(s.generationProducer.PLAN_GENERATION_PAGE_SAMPLE);
  assert.deepEqual(s.generationSerializer.serializePlanGenerationPage(page), page);
  const empty = wire(s.generationSerializer.serializePlanGenerationPage({ items: [], total: 0, page: 1, pageSize: 20 }));
  assert.deepEqual(empty, { items: [], total: 0, page: 1, pageSize: 20 });
  checks.push('actual-canonical-generation-serializer-and-immutable-plan-source-binding');

  const originalFetch = globalThis.fetch, calls = [];
  let responseValue = a.indexes, status = 200;
  globalThis.fetch = async (url, init) => {
    calls.push({ url: new URL(url), init });
    return new Response(JSON.stringify(status === 200 ? s.envelope.createSuccessEnvelope(responseValue)
      : { success: false, data: null, message: 'Denied' }), { status, headers: { 'content-type': 'application/json' } });
  };
  try {
    const sdk = s.sdk.createClientApi(() => 'https://b21.invalid/api');
    let fence = new s.Fence(); fence.activate();
    const indexed = s.indexedApi.createIndexedKnowledgeQuestionsApi(sdk, fence);
    assert.deepEqual(await indexed.indexes(s.indexedProducer.sampleEnterpriseId, 1, 20), a.indexes);
    responseValue = a.detail;
    assert.deepEqual(await indexed.read(s.indexedProducer.sampleEnterpriseId, detail.question.id), a.detail);
    responseValue = a.citation;
    assert.deepEqual(await indexed.citation(s.indexedProducer.sampleEnterpriseId, detail.question.id, a.citation.chunk.id), a.citation);
    fence = new s.Fence(); fence.activate();
    const api = s.generationApi.createMarketingPlanGenerationApi(sdk, fence);
    responseValue = b;
    assert.deepEqual(await api.detail(gen.enterpriseId, gen.recordId, gen.id), b);
    for (const denial of [401, 403]) {
      status = denial; const f = new s.Fence(); f.activate(); let denied = 0;
      const deniedApi = s.generationApi.createMarketingPlanGenerationApi(sdk, f, undefined, () => denied++);
      await assert.rejects(deniedApi.detail(gen.enterpriseId, gen.recordId, gen.id));
      assert.equal(denied, 1); assert.throws(() => f.begin());
    }
    for (const call of calls) {
      assert.equal(call.init.credentials, 'include'); assert.equal(call.init.cache, 'no-store');
      assert.equal(call.init.method ?? 'GET', 'GET');
    }
  } finally { globalThis.fetch = originalFetch; }
  checks.push('actual-SDK-envelope-read-adapters-and-identity-denials');
  checks.push(...await runOriginalAuditContract(s));
  if (s.auditExport) checks.push(...await runAuditExportContract(s));
  return { status: 'PASS', evidence: 'PRODUCTION_SOURCE_IN_PROCESS', checks,
    auditExportC: s.auditExport ? 'PRODUCTION_SOURCE_IN_PROCESS' : 'NOT_RUN_ACTUAL_C_SOURCE_REQUIRED', liveHttp: 'NOT_RUN', database: 'NOT_RUN', modelRequests: 0 };
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const args = process.argv.slice(2);
  assert.ok(args.length === 0 || ([2, 4].includes(args.length) && args[0] === '--source-root' && (args.length === 2 || args[2] === '--audit-root')), 'B21_CONTRACT_USAGE');
  try { console.log(JSON.stringify(await runContract({ sourceRoot: args[1], auditRoot: args[3] }), null, 2)); }
  catch (error) { console.error(JSON.stringify({ status: 'FAIL', reason: error.code ?? error.name, liveHttp: 'NOT_RUN', database: 'NOT_RUN', modelRequests: 0 })); process.exitCode = 1; }
}
