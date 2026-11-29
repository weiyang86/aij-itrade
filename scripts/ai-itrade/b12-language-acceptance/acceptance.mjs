// Pure import. All effects are explicit ports; tests substitute these ports, never a model.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { draftFor, promptVersion, samples } from './samples.mjs';

export const sha256 = value => createHash('sha256').update(value).digest('hex');
const id = value => assert.match(value, /^[A-Za-z0-9_-]{1,128}$/);
const integer = value => assert.ok(Number.isSafeInteger(value) && value >= 1);
const same = (a, b) => assert.deepEqual(a, b);
const stop = code => { throw Object.assign(new Error(code), { safeCode: code }); };
const terminal = g => g.status === 'failed' || g.outcomeUncertain === true;

export function assertAdmission(value) {
  assert.equal(value.status, 'PASS'); assert.equal(value.action, 'plan');
  assert.equal(value.nextRequestFits, true);
  assert.ok(Number.isSafeInteger(value.budget.newSlots) && value.budget.newSlots >= 0 && value.budget.newSlots < 8);
  assert.equal(value.requestHardLimit, 36); assert.equal(value.configuredRequestLimit, 36);
  assert.equal(value.historicalRowsAndUnknownReservationsPreserved, true);
  // Prices, reservations and money calculations remain entirely with the original plan owner.
}

function assertTask(task, row, context, draft) {
  id(task.id); integer(task.revision);
  assert.equal(task.enterpriseId, context.enterpriseId); assert.equal(task.ownerMemberId, context.memberId);
  assert.equal(task.synthetic, true); assert.equal(task.step, 4); same(task.draft, draft);
  if (row.recordId) assert.equal(task.id, row.recordId);
  if (row.sourceRevision) assert.equal(task.revision, row.sourceRevision);
}

function assertGeneration(g, row, context, sample) {
  id(g.id); assert.equal(g.recordId, row.recordId); assert.equal(g.enterpriseId, context.enterpriseId);
  assert.equal(g.sourceRevision, row.sourceRevision); assert.equal(g.sourceIsCurrent, true);
  assert.equal(g.language, sample.language); assert.equal(g.requestedByCurrentMember, true);
  assert.equal(g.promptVersion, promptVersion);
  assert.ok(['queued', 'running', 'succeeded', 'failed'].includes(g.status));
  assert.ok(Number.isSafeInteger(g.resultRevision) && g.resultRevision >= 0);
  assert.equal(typeof g.outcomeUncertain, 'boolean');
  if (row.generationId) assert.equal(g.id, row.generationId);
  if (g.runId !== null) id(g.runId);
  if (row.runId) assert.equal(g.runId, row.runId);
  assert.equal(g.errorCode, g.status === 'failed' ? 'MODEL_FAILED' : null);
}

function assertVersions(detail, row, context) {
  assert.ok(Array.isArray(detail.versions) && detail.versions.length <= 1000);
  const versions = [...detail.versions].sort((a, b) => a.revision - b.revision);
  assert.equal(versions.length, detail.generation.resultRevision);
  for (const [index, version] of versions.entries()) {
    assert.equal(version.revision, index + 1); assert.equal(version.runId, row.runId);
    assert.equal(version.promptVersion, promptVersion); assert.equal(version.actorMemberId, context.memberId);
    assert.equal(version.origin, index === 0 ? 'generated' : 'edited');
    assert.ok(typeof version.text === 'string' && version.text.trim().length > 0 && version.text.length <= 20000);
  }
  return versions;
}

function assertOriginal(evidence, row, context, sample, draft, generatedText) {
  const g = evidence.binding, run = evidence.run;
  assert.equal(g.id, row.generationId); assert.equal(g.recordId, row.recordId);
  assert.equal(g.projectId, context.projectId); assert.equal(g.enterpriseId, context.enterpriseId);
  assert.equal(g.workspaceId, context.workspaceId); assert.equal(g.requesterMemberId, context.memberId);
  assert.equal(g.sourceRevision, row.sourceRevision); assert.equal(g.language, sample.language);
  assert.equal(g.promptVersion, promptVersion); assert.equal(g.runId, row.runId);
  const key = sha256(JSON.stringify([context.projectId, context.enterpriseId, row.recordId, context.memberId, row.sourceRevision, row.requestKey]));
  assert.equal(g.idempotencyKey, key);
  assert.equal(run.id, row.runId); assert.equal(run.idempotencyKey, key);
  assert.equal(run.projectId, context.projectId); assert.equal(run.workspaceId, context.workspaceId);
  assert.equal(run.memberId, context.memberId); assert.equal(run.agentCode, 'itrade-marketing-copy-v1');
  id(run.jobId); assert.equal(run.status, 'succeeded'); assert.equal(run.promptVersion, promptVersion);
  assert.ok(Number.isSafeInteger(run.maxOutputTokens) && run.maxOutputTokens > 0 && run.maxOutputTokens <= 1500);
  same(run.input, { product: draft.product, markets: draft.markets.join('、'), countries: draft.countries.join('、'),
    language: sample.language, goal: draft.goal });
  assert.equal(run.outputSha256, sha256(generatedText));
  assert.ok(evidence.traces.length > 0 && evidence.traces.length <= 8);
  for (const trace of evidence.traces) {
    id(trace.id); assert.equal(trace.projectId, context.projectId); assert.equal(trace.jobId, run.jobId);
    assert.equal(trace.capabilityCode, 'text.generate'); assert.equal(trace.modelCode, run.modelCode);
    assert.equal(trace.providerCode, run.providerCode);
    integer(trace.attempt);
  }
  assert.equal(new Set(evidence.traces.map(trace => trace.attempt)).size, evidence.traces.length);
  const latest = [...evidence.traces].sort((a, b) => b.attempt - a.attempt)[0];
  assert.equal(latest.status, 'succeeded');
  assert.ok(Number.isSafeInteger(latest.completionTokens) && latest.completionTokens >= 0 && latest.completionTokens <= 1500);
  return { runId: run.id, status: run.status, jobId: run.jobId, traceIds: evidence.traces.map(t => t.id),
    promptVersion, generatedOutputSha256: run.outputSha256, completionTokens: latest.completionTokens, originalOwnerRead: true };
}

// Checkpoints are tool workflow evidence, never another request counter or cost ledger.
export async function executeAcceptance(ports, { session = 'b12-five', languages = samples.map(s => s.code), reviews = {}, maxRefresh = 6 } = {}) {
  assert.match(session, /^[a-z0-9-]{1,16}$/);
  assert.ok(Array.isArray(languages) && languages.length > 0 && new Set(languages).size === languages.length);
  assert.ok(languages.every(code => samples.some(s => s.code === code)));
  assert.ok(Number.isSafeInteger(maxRefresh) && maxRefresh >= 0 && maxRefresh <= 12);
  const context = { ...ports.context, session };
  for (const key of ['projectId', 'enterpriseId', 'workspaceId', 'memberId']) id(context[key]);
  const state = await ports.load() ?? { schemaVersion: 1, context, rows: {} };
  assert.equal(state.schemaVersion, 1); same(state.context, context);
  for (const code of Object.keys(reviews)) {
    if (!state.rows[code]?.generatedSha256) stop('REVIEW_REQUIRES_EXISTING_GENERATED_RESULT');
  }
  const save = () => ports.save(structuredClone(state));
  for (const sample of samples.filter(s => languages.includes(s.code))) {
    const row = state.rows[sample.code] ??= { language: sample.language, code: sample.code,
      requestKey: `b12_${sha256(JSON.stringify([context, sample.code])).slice(0, 48)}`, status: 'NEW', refreshes: 0 };
    assert.equal(row.language, sample.language);
    assert.equal(row.requestKey, `b12_${sha256(JSON.stringify([context, sample.code])).slice(0, 48)}`);
    const draft = draftFor(sample, context.enterpriseId, session);
    let stage = 'task';
    try {
      // Never retry an ambiguous create. Recover the unique synthetic source by bounded original list reads.
      if (!row.recordId && row.createIntent) {
        const found = await ports.findTasks(draft.product);
        if (found.length !== 1) stop('TASK_CREATE_UNCERTAIN');
        assertTask(found[0], row, context, draft); row.recordId = found[0].id; row.sourceRevision = found[0].revision;
      }
      if (!row.recordId) {
        row.createIntent = true; await save();
        const task = await ports.createTask({ enterpriseId: context.enterpriseId, draft, step: 4 });
        // Preserve identity immediately, even when a later contract assertion fails.
        row.recordId = task.id; row.sourceRevision = task.revision; await save();
        assertTask(task, row, context, draft);
      }
      id(row.recordId); integer(row.sourceRevision);
      const source = await ports.taskDetail(row.recordId); assertTask(source, row, context, draft);
      const sourceVersions = await ports.taskVersions(row.recordId);
      assert.equal(sourceVersions.length, 1); same(sourceVersions[0].draft, draft);
      assert.equal(sourceVersions[0].revision, row.sourceRevision); assert.equal(sourceVersions[0].actorMemberId, context.memberId);
      assert.equal(sourceVersions[0].step, 4);
      stage = 'generation';
      let detail;
      if (row.generationId) { id(row.generationId); detail = await ports.detail(row.recordId, row.generationId); }
      else if (row.submitIntent) {
        const listed = await ports.list(row.recordId), found = listed.items;
        // Dedicated task must have exactly one request: never guess among runs or issue another POST.
        if (listed.total !== 1 || found.length !== 1) stop('SUBMIT_UNCERTAIN');
        assertGeneration(found[0], row, context, sample);
        row.generationId = found[0].id; row.runId = found[0].runId; await save();
        detail = await ports.detail(row.recordId, row.generationId);
      } else {
        stage = 'admission'; const admission = await ports.admission(); assertAdmission(admission);
        assert.equal(admission.projectId, context.projectId);
        row.admission = { nextRequestFits: true, newSlots: admission.budget.newSlots, source: 'b12-model-configuration.mjs plan' };
        // Durable intent precedes the only potentially paid submit. No automatic resubmission, even after a crash.
        row.submitIntent = true; row.status = 'SUBMIT_INTENT'; await save();
        stage = 'submit'; detail = await ports.submit(row.recordId, { enterpriseId: context.enterpriseId,
          expectedSourceRevision: row.sourceRevision, requestKey: row.requestKey, language: sample.language });
      }
      const observe = async value => {
        const g = value.generation;
        row.observed = { status: g.status, outcomeUncertain: g.outcomeUncertain, errorCode: g.errorCode,
          resultRevision: g.resultRevision, runId: g.runId, generationId: g.id };
        await save(); assertGeneration(g, row, context, sample);
        row.generationId = g.id; if (g.runId) row.runId = g.runId; await save();
        if (terminal(g)) stop(g.outcomeUncertain ? 'MODEL_OUTCOME_UNKNOWN' : 'MODEL_FAILED');
        return value;
      };
      detail = await observe(detail);
      stage = 'refresh';
      for (let n = 0; detail.generation.status !== 'succeeded' && n < maxRefresh; n++) {
        // A refresh without a bound Run can submit; require manual root reconciliation instead.
        if (!row.runId) stop('UNBOUND_RUN_UNCERTAIN');
        await ports.sleep(2000); row.refreshes++; await save();
        detail = await observe(await ports.refresh(row.recordId, row.generationId));
      }
      if (detail.generation.status !== 'succeeded') stop('POLL_BOUND_REACHED');
      id(row.runId);
      stage = 'original-run-trace';
      let versions = assertVersions(detail, row, context);
      const generated = versions[0];
      row.original = assertOriginal(await ports.inspect(row.generationId), row, context, sample, draft, generated.text);
      delete row.originalObserved;
      const generatedSha256 = sha256(generated.text);
      if (row.generatedSha256) assert.equal(generatedSha256, row.generatedSha256);
      row.generatedSha256 = generatedSha256; row.generatedText = generated.text;
      stage = 'human-review';
      const review = reviews[sample.code];
      if (!row.editIntent && !review) { row.status = 'REVIEW_PENDING'; row.failure = null; await save(); continue; }
      if (!row.editIntent) {
        assert.equal(review.generatedSha256, generatedSha256); assert.equal(review.language, sample.language);
        assert.equal(review.languageJudgment, 'accepted-for-synthetic-test');
        assert.ok(typeof review.reviewerNote === 'string' && review.reviewerNote.trim().length >= 1 && review.reviewerNote.length <= 500);
        assert.ok(typeof review.editedText === 'string' && review.editedText.trim().length > 0 && review.editedText.trim().length <= 20000);
        assert.notEqual(review.editedText.trim(), generated.text);
        assert.equal(versions.length, 1);
        row.editIntent = { expectedRevision: 1, text: review.editedText.trim(), generatedSha256,
          languageJudgment: review.languageJudgment, reviewerNote: review.reviewerNote };
        await save();
      }
      if (review) { assert.equal(review.generatedSha256, row.editIntent.generatedSha256); assert.equal(review.editedText.trim(), row.editIntent.text); }
      stage = 'save-edited-version';
      if (versions.length === 1) {
        // CAS prevents duplicate edits after an uncertain PATCH. Re-read on every invocation first.
        detail = await observe(await ports.saveResult(row.recordId, row.generationId,
          { enterpriseId: context.enterpriseId, expectedResultRevision: 1, text: row.editIntent.text }));
        versions = assertVersions(detail, row, context);
      }
      assert.equal(versions.length, 2); assert.equal(versions[1].text, row.editIntent.text);
      row.savedEditRevision = 2; row.savedEditSha256 = sha256(versions[1].text); await save();
      stage = 'reread-and-export';
      const reread = await observe(await ports.detail(row.recordId, row.generationId));
      same(assertVersions(reread, row, context), versions);
      const listed = await ports.list(row.recordId);
      assert.equal(listed.total, 1); assert.equal(listed.items.length, 1);
      assertGeneration(listed.items[0], row, context, sample); assert.equal(listed.items[0].resultRevision, 2);
      const refreshed = await observe(await ports.refresh(row.recordId, row.generationId));
      same(assertVersions(refreshed, row, context), versions);
      const exported = await ports.exportVersion(row.recordId, row.generationId, 2);
      assert.equal(exported.format, 'ai-itrade-marketing-result/v1'); assertGeneration(exported.generation, row, context, sample);
      assert.equal(exported.generation.resultRevision, 2); assert.equal(exported.source.revision, row.sourceRevision);
      same(exported.source.draft, draft); same(exported.version, versions[1]);
      row.export = { selectedRevision: 2, textSha256: sha256(exported.version.text),
        payloadSha256: sha256(JSON.stringify(exported)), sourceMatches: true, versionMatches: true };
      row.status = 'HTTP_CHAIN_VERIFIED'; row.failure = null; await save();
    } catch (error) {
      row.status = 'STOP'; row.failure = { stage, code: error?.safeCode ?? 'CONTRACT_OR_PORT_FAILURE' };
      if (row.runId && row.generationId) {
        try {
          const actual = await ports.inspect(row.generationId);
          row.originalObserved = { runId: actual.run.id, status: actual.run.status,
            traceIds: actual.traces.map(trace => trace.id), verified: false };
        } catch { row.originalObserved = { available: false, verified: false }; }
      }
      await save(); break; // No further submissions after a failed or uncertain language.
    }
  }
  const all = samples.map(sample => state.rows[sample.code]);
  state.lastSelection = languages;
  state.status = all.some(row => row?.status === 'STOP') ? 'FAIL'
    : all.every(row => row?.status === 'HTTP_CHAIN_VERIFIED') ? 'HTTP_CHAIN_VERIFIED'
      : all.some(row => row?.status === 'HTTP_CHAIN_VERIFIED') ? 'PARTIAL_CHAIN_VERIFIED' : 'REVIEW_PENDING';
  state.remainingAcceptance = ['root language judgment limitations', 'refresh/relogin in original UI', 'native 1440/390', 'owner acceptance'];
  await save(); return state;
}
