import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadSources } from './sources.mjs';
import { createSessionTransport, readPrivateJson } from './transport.mjs';

const indexed = '/client/plugins/ai-itrade/indexed-knowledge-questions';
const knowledge = '/client/plugins/ai-itrade/enterprise-knowledge';
const generic = '/client/ai/knowledge';
const enc = encodeURIComponent;
const scope = () => randomUUID().replaceAll('-', '').slice(0, 10);
const query = (enterpriseId, extra = {}) => '?' + new URLSearchParams({ enterpriseId, ...extra });
const paths = row => ({
  plan: `/client/plugins/ai-itrade/marketing-tasks/${enc(row.recordId)}/plan-generations`,
  original: `/client/plugins/ai-itrade/marketing-generation/${enc(row.recordId)}`,
});
const pageShape = (v, page, size = 20) => {
  assert.ok(v && Array.isArray(v.items)); assert.ok(Number.isSafeInteger(v.total) && v.total >= 0);
  assert.equal(v.page, page); assert.equal(v.pageSize, size);
  assert.equal(v.items.length, Math.min(size, Math.max(0, v.total - (page - 1) * size)));
};

/** Plain B9-compatible h.client injection. Does not invoke h.login, h.sql, h.admin or model endpoints. */
export async function runReadOnlyHttp({ h, reference, sourceRoot, sources = loadSources(sourceRoot) }) {
  assert.ok(h && typeof h.client === 'function' && reference && typeof reference.enterpriseId === 'string');
  assert.ok(Array.isArray(reference.questions) && reference.questions.length > 0, 'B21_ROOT_QUESTION_REFERENCE_REQUIRED');
  assert.ok(Array.isArray(reference.generations) && reference.generations.length > 0, 'B21_ROOT_GENERATION_REFERENCE_REQUIRED');
  const checks = [], s = sources, run = scope(); let seq = 0;
  const get = async (actor, path, expected = 200, options) => (await h.client(actor, 'b21_read_' + run + '_' + (++seq), path, expected, options)).data;
  const exported = async (actor, path) => {
    const value = await h.client(actor, 'b21_download_' + run + '_' + (++seq), path, 200);
    assert.match(value.response.headers.get('content-disposition') ?? '', /^attachment;/i, 'B21_GUARDED_ATTACHMENT_REQUIRED');
    return value.data;
  };
  for (const row of reference.questions) {
    const e = row.enterpriseId ?? reference.enterpriseId, q = query(e), id = row.questionId;
    assert.ok(id && row.indexId && row.actor !== undefined);
    const detail = s.indexedModel.question(await get(row.actor, `${indexed}/questions/${enc(id)}${q}`), id);
    assert.equal(detail.index.id, row.indexId);
    if (row.source) assert.deepEqual(detail.index.source, row.source);
    if (row.query) assert.equal(detail.query, row.query);
    if (row.requireAnswered !== false) assert.equal(detail.question.status, 'answered', 'B21_ACTUAL_ANSWER_REQUIRED');
    if (row.requirePdf) assert.ok(detail.inputChunks.some(c => c.fileId && c.fileChecksum && c.pages.length > 0));
    const index = await get(row.actor, `/client/plugins/ai-itrade/knowledge-index/indexes/${enc(row.indexId)}${q}`);
    assert.equal(index.contentDigest, detail.index.contentDigest);
    for (const chunk of detail.inputChunks) {
      const persisted = await get(row.actor, `/client/plugins/ai-itrade/knowledge-index/indexes/${enc(row.indexId)}/chunks/${enc(chunk.id)}${q}`);
      for (const key of ['id', 'indexId', 'indexVersion', 'source', 'start', 'end', 'content', 'contentDigest', 'pages', 'fileId', 'fileChecksum', 'parserVersion']) {
        assert.deepEqual(persisted[key], chunk[key], 'B21_INPUT_MUST_BE_ACTUAL_PERSISTED_CHUNK');
      }
      const citation = await get(row.actor, `${indexed}/questions/${enc(id)}/citations/${enc(chunk.id)}${q}`);
      s.indexedModel.citation(citation, detail, chunk.id);
    }
    for (const p of [1, 2, 10000]) {
      const history = await get(row.actor, `${indexed}/questions${query(e, { page: p, pageSize: 20 })}`);
      s.indexedModel.page(history, p, s.indexedModel.summary, x => x.question.id);
      const indexes = await get(row.actor, `${indexed}/indexes${query(e, { page: p, pageSize: 20 })}`);
      s.indexedModel.page(indexes, p, s.indexedModel.index, x => x.id);
    }
    if (row.genericReadExpected !== undefined) {
      const result = await get(row.actor, `${generic}/questions/${enc(id)}`, row.genericReadExpected,
        { headers: { 'x-aij-workspace-id': row.workspaceId ?? reference.workspaceId } });
      if (row.genericReadExpected === 200) assert.equal(result.id, id);
    }
    if (row.crossActor !== undefined) await get(row.crossActor, `${indexed}/questions/${enc(id)}${q}`, 404);
    if (reference.crossEnterpriseId) await get(row.actor, `${indexed}/questions/${enc(id)}${query(reference.crossEnterpriseId)}`, [403, 404]);
    checks.push({ name: 'persisted-index-input-chunks-citations-history-paging', status: 'PASS', questionId: id });
  }
  for (const row of reference.generations) {
    const e = row.enterpriseId ?? reference.enterpriseId, q = query(e), p = paths(row), id = row.generationId;
    assert.ok(row.actor !== undefined && id && row.recordId);
    const canonical = await get(row.actor, `${p.original}/requests/${enc(id)}${q}`);
    assert.equal(canonical.generation.id, id); assert.equal(canonical.generation.recordId, row.recordId);
    if (!row.legacy) {
      assert.ok(row.planBinding, 'B21_ROOT_EXACT_PLAN_BINDING_REQUIRED');
      const detail = await get(row.actor, `${p.plan}/${enc(id)}${q}`);
      assert.deepEqual(detail.generation, canonical.generation); assert.deepEqual(detail.versions, canonical.versions);
      assert.deepEqual(detail.planBinding, row.planBinding);
      s.generationModel.validatePlanGenerationBinding(detail.planBinding, detail.generation, { id: row.recordId, enterpriseId: e });
      const repeated = await get(row.actor, `${p.plan}/${enc(id)}${q}`);
      assert.deepEqual(repeated.planBinding, detail.planBinding);
      for (const page of [1, 2, 10000]) pageShape(await get(row.actor, p.plan + query(e, { page, pageSize: 20 })), page);
    }
    for (const page of [1, 2, 10000]) pageShape(await get(row.actor, p.original + query(e, { page, pageSize: 20 })), page);
    assert.ok(Number.isInteger(row.revision) && row.revision > 0, 'B21_SAVED_CANONICAL_VERSION_REQUIRED');
    const version = canonical.versions.find(v => v.revision === row.revision); assert.ok(version);
    const originalExport = await exported(row.actor, `${p.original}/requests/${enc(id)}/versions/${row.revision}/export${q}`);
    assert.equal(originalExport.format, 'ai-itrade-marketing-result/v1'); assert.deepEqual(originalExport.version, version);
    if (!row.legacy) {
      const boundExport = await exported(row.actor, `${p.plan}/${enc(id)}/versions/${row.revision}/export${q}`);
      assert.deepEqual(boundExport.version, version); assert.deepEqual(boundExport.planBinding, row.planBinding);
      assert.deepEqual(boundExport.source, originalExport.source);
    }
    checks.push({ name: row.legacy ? 'legacy-unlinked-original-history-and-export' : 'plan-binding-canonical-history-selected-version-export', status: 'PASS', generationId: id });
  }
  if (typeof h.anonymous === 'function') {
    await h.anonymous('b21_anonymous_' + run, indexed + '/indexes' + query(reference.enterpriseId), 401);
    checks.push({ name: 'anonymous-denied', status: 'PASS' });
  }
  return { status: 'PASS', evidence: 'LIVE_HTTP_READS', checks, modelRequests: 0, toolDatabaseWrites: 0,
    idempotency: 'NOT_RUN_ROOT_NECESSARY_CALL_EVIDENCE_REQUIRED', sourceTransitions: 'NOT_RUN_ROOT_EXPLICIT_HELPERS_REQUIRED' };
}

/** Call inside root-owned source/query-permission transitions. Never changes any state itself. */
export async function checkQuestionDenied({ h, row, enterpriseId, workspaceId, expected = 404, historyExpected = 200 }) {
  assert.ok([401, 403, 404, 409, 410].includes(expected)); let seq = 0; const run = scope();
  const e = row.enterpriseId ?? enterpriseId, q = query(e), id = enc(row.questionId), doc = enc(row.documentId ?? row.source?.documentId);
  assert.ok(row.documentId || row.source?.documentId, 'B21_ORIGINAL_DOCUMENT_REFERENCE_REQUIRED');
  assert.ok(Array.isArray(row.chunkIds) && row.chunkIds.length, 'B21_PERSISTED_CHUNK_IDS_REQUIRED');
  const get = (path, status = expected, options) => h.client(row.actor, 'b21_qdeny_' + run + '_' + (++seq), path, status, options);
  await get(`${indexed}/questions/${id}${q}`);
  for (const chunk of row.chunkIds) await get(`${indexed}/questions/${id}/citations/${enc(chunk)}${q}`);
  await get(`${knowledge}/questions/${id}${q}`);
  await get(`${knowledge}/questions/${id}/citations/${doc}${q}`);
  const headers = { 'x-aij-workspace-id': row.workspaceId ?? workspaceId }; assert.ok(headers['x-aij-workspace-id']);
  await get(`${generic}/questions/${id}`, expected, { headers });
  await get(`${generic}/questions/${id}/citations/${doc}`, expected, { headers });
  for (let page = 1; ; page++) {
    assert.ok(page <= 100, 'B21_HISTORY_TOO_LARGE_NARROW_FIXTURE');
    const history = await get(`${indexed}/questions${query(e, { page, pageSize: 20 })}`, historyExpected);
    if (historyExpected !== 200) break;
    pageShape(history.data, page);
    assert.ok(!history.data.items.some(v => v.question.id === row.questionId), 'B21_WITHDRAWN_QUESTION_MUST_NOT_APPEAR_IN_HISTORY');
    if (page * 20 >= history.data.total) break;
  }
  return { status: 'PASS', name: 'source-or-query-revocation-indexed-original-generic-citation-and-history-denied', modelRequests: 0 };
}

/** Root must establish revocation first. PATCH denial is a separate explicit opt-in. */
export async function checkGenerationDenied({ h, row, enterpriseId, expected = 404, listExpected = 200, allowDeniedEdit = false }) {
  assert.ok(!row.legacy, 'B21_DO_NOT_DENY_LEGACY_UNLINKED_FIXTURE');
  assert.ok([401, 403, 404].includes(expected)); let seq = 0; const run = scope();
  const name = label => 'b21_' + label + '_' + run + '_' + (++seq);
  const e = row.enterpriseId ?? enterpriseId, q = query(e), p = paths(row), id = enc(row.generationId);
  for (const [list, item] of [[p.plan, `${p.plan}/${id}`], [p.original, `${p.original}/requests/${id}`]]) {
    for (let page = 1; ; page++) {
      assert.ok(page <= 100, 'B21_HISTORY_TOO_LARGE_NARROW_FIXTURE');
      const result = await h.client(row.actor, name('glistdeny'), list + query(e, { page, pageSize: 20 }), listExpected);
      if (listExpected !== 200) break;
      pageShape(result.data, page);
      assert.ok(!result.data.items.some(v => v.id === row.generationId), 'B21_LINKED_GENERATION_MUST_NOT_APPEAR_IN_HISTORY');
      if (page * 20 >= result.data.total) break;
    }
    await h.client(row.actor, name('gdetaildeny'), item + q, expected);
    await h.client(row.actor, name('gexportdeny'), `${item}/versions/${row.revision}/export${q}`, expected);
    if (allowDeniedEdit) {
      assert.ok(Number.isInteger(row.expectedResultRevision) && row.expectedResultRevision > 0);
      await h.client(row.actor, name('gsavedeny'), item + '/result', expected,
        { method: 'PATCH', allowDeniedEdit: true, body: { enterpriseId: e, expectedResultRevision: row.expectedResultRevision,
          text: 'B21 denial probe; this text must never be saved.' } });
    }
  }
  return { status: 'PASS', name: 'bound-and-original-generation-list-detail-export-and-optional-edit-denial', editDenial: allowDeniedEdit ? 'PASS' : 'NOT_RUN', modelRequests: 0 };
}

/** Consume root's two ACTUAL necessary-call/replay responses and durable original-owner counts; makes no calls. */
export function checkOriginalReplayEvidence({ first, replay, beforeCount, afterCount, changedRequestStatus, kind }) {
  assert.ok(['question', 'generation'].includes(kind));
  assert.ok(Number.isSafeInteger(beforeCount) && Number.isSafeInteger(afterCount));
  assert.equal(afterCount, beforeCount + 1, 'B21_ONE_ORIGINAL_EXECUTION_ONLY');
  assert.equal(changedRequestStatus, 409);
  if (kind === 'question') {
    assert.equal(replay.question.id, first.question.id); assert.equal(replay.question.idempotentReplay, true);
    assert.deepEqual(replay.index, first.index); assert.deepEqual(replay.inputChunks, first.inputChunks);
  } else {
    assert.equal(replay.generation.id, first.generation.id); assert.deepEqual(replay.planBinding, first.planBinding);
  }
  return { status: 'PASS', name: 'root-original-replay-same-binding-conflict-and-durable-single-execution-count', modelRequestsByTool: 0 };
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  // Without --execute there are no file reads (including sessions), imports of private setup or requests.
  const argv = process.argv.slice(2);
  if (argv.length !== 7 || argv[0] !== '--execute' || argv[1] !== '--source-root' || argv[3] !== '--sessions' || argv[5] !== '--reference') {
    console.error('Usage: http.mjs --execute --source-root ROOT --sessions ABS_PRIVATE_JSON --reference ABS_PRIVATE_JSON'); process.exitCode = 1;
  } else {
    try {
      const h = createSessionTransport(readPrivateJson(argv[4]));
      const result = await runReadOnlyHttp({ h, reference: readPrivateJson(argv[6]), sourceRoot: argv[2] });
      console.log(JSON.stringify({ ...result, requests: h.requests }, null, 2));
    } catch (error) {
      // Raw errors, SQL, bodies, session values and exception stacks are deliberately excluded.
      console.error(JSON.stringify({ status: 'FAIL', reason: error.code ?? error.name, modelRequests: 0 })); process.exitCode = 1;
    }
  }
}
