import assert from 'node:assert/strict';
import { BASE, GENERIC, LIMITS, TOPICS, assertBudget, assertLocations, assertNoNewRuns, assertSearch, queryString, questionAllowance } from './plan.mjs';

// No submit callback exists here: waiting can only read or explicitly refresh ONE bound Run.
export async function awaitAnswer(initial, { read, refresh, delay }, limits = LIMITS) {
  let value = initial;
  for (let attempt = 0; attempt <= limits.refreshes; attempt++) {
    if (value.status === 'answered') return value;
    if (['failed', 'refused'].includes(value.status)) throw Object.assign(new Error(), { code: 'PROVIDER_FAILED' });
    assert.ok(['queued', 'running'].includes(value.status));
    value = await read();
    if (value.status === 'answered') return value;
    if (['failed', 'refused'].includes(value.status)) throw Object.assign(new Error(), { code: 'PROVIDER_FAILED' });
    if (attempt === limits.refreshes) break;
    await delay(limits.delayMs); // At least five seconds between explicit refreshes; no busy HTTP polling.
    value = await refresh();
  }
  throw Object.assign(new Error(), { code: 'PENDING_TIMEOUT' });
}

export async function runQuestions(c) {
  const { r, report, documents, call } = c, a = r.scope.enterpriseA, qs = queryString(a), consume = questionAllowance();
  const completed = []; report.providerResults = [];
  for (const topic of TOPICS) {
    c.stage = 'question_budget_' + topic.code;
    const budget = await r.accounting(); assertBudget(budget, 1);
    assert.ok(budget.attempted - report.before.attempted < LIMITS.questions);
    consume(topic.code);
    const query = `${c.marker} ${topic.code}`, idempotencyKey = 'b11knowledge:' + c.marker + ':' + topic.code;
    // Exactly ONE questions POST for this theme, no replay/retry POST even after transport failure.
    const submitted = await call(1, 'question_submit_' + topic.code, BASE + '/questions', [201, 404], {
      method: 'POST', body: { enterpriseId: a, query, idempotencyKey } });
    if (submitted.response.status === 404) {
      report.notConnected.push('POST questions'); throw Object.assign(new Error(), { code: 'NOT_CONNECTED' });
    }
    const id = submitted.data.id; assert.ok(!report.questionIds.includes(id)); report.questionIds.push(id);
    const bound = await r.questionBinding(id, documents, false, { query, idempotencyKey });
    report.providerResults.push({ topic: topic.name, questionId: id, runId: bound.runId, status: submitted.data.status });
    const sameRun = async () => {
      const current = await r.questionBinding(id, documents); assert.equal(current.runId, bound.runId); assert.equal(current.jobId, bound.jobId);
    };
    const readOrRefresh = async refresh => {
      const before = await r.accounting();
      const result = await call(1, (refresh ? 'refresh_' : 'question_read_') + topic.code, BASE + '/questions/' + id + (refresh ? '/refresh' : qs),
        refresh ? [201, 404] : 200, refresh ? { method: 'POST', body: { enterpriseId: a } } : undefined);
      if (refresh && result.response.status === 404) {
        report.notConnected.push('POST questions/:id/refresh'); throw Object.assign(new Error(), { code: 'NOT_CONNECTED' });
      }
      assert.equal(result.data.id, id); assertNoNewRuns(before, await r.accounting()); await sameRun();
      return result.data;
    };
    const answer = await awaitAnswer(submitted.data, {
      read: () => readOrRefresh(false), refresh: () => readOrRefresh(true), delay: r.delay,
    });
    assert.equal(answer.status, 'answered'); assert.ok(typeof answer.answer === 'string' && answer.answer.trim());
    assertSearch({ result: 'EVIDENCE_FOUND', refusalCode: null, citations: answer.citations }, documents);
    const binding = await r.questionBinding(id, documents, true, { query, idempotencyKey });
    assert.equal(binding.runId, bound.runId); assert.equal(binding.jobId, bound.jobId);
    Object.assign(report.providerResults.at(-1), binding, { status: 'answered', answerStoredOnlyByOriginalOwner: true });
    completed.push({ id, citations: answer.citations, binding, answer: answer.answer });
    c.pass('real_' + topic.code + '_original_question_run_job_trace_source_versions');
  }

  c.stage = 'successful_question_reread_and_citations';
  const beforeHistory = await r.accounting();
  const history = (await call(1, 'own_question_history', BASE + '/questions' + queryString(a, { page: '1', pageSize: '100' }), 200)).data;
  for (const item of completed) {
    assert.ok(history.items.some(q => q.id === item.id));
    const again = (await call(1, 'successful_question_reread', BASE + '/questions/' + item.id + qs, 200)).data;
    assert.equal(again.id, item.id); assert.equal(again.status, 'answered'); assert.equal(again.answer, item.answer); assert.deepEqual(again.citations, item.citations);
    for (const citation of item.citations) {
      const source = (await call(1, 'successful_citation_reread', BASE + '/questions/' + item.id + '/citations/' + citation.documentId + qs, 200)).data;
      const doc = documents.get(citation.documentId); assert.equal(source.questionId, item.id); assert.equal(source.updatedAt, citation.updatedAt);
      assert.equal(source.documentId, doc.id); assert.equal(source.sourceState, 'CURRENT');
      assertLocations(source, doc.content); assert.equal(source.excerpt, citation.excerpt); assert.deepEqual(source.locations, citation.locations);
    }
    for (const [member, enterpriseId] of [[0, a], [2, a], [4, r.scope.enterpriseB], [4, a], [1, r.scope.forgedEnterprise]]) {
      await call(member, 'private_question_denied', BASE + '/questions/' + item.id + queryString(enterpriseId), [403, 404]);
      for (const citation of item.citations) await call(member, 'private_citation_denied', BASE + '/questions/' + item.id
        + '/citations/' + citation.documentId + queryString(enterpriseId), [403, 404]);
    }
    await r.h.anonymous(c.name('anonymous_question'), BASE + '/questions/' + item.id + qs, 401);
    for (const member of [0, 1]) await call(member, 'generic_private_question_denied', GENERIC + '/questions/' + item.id, 404,
      { headers: { 'x-aij-workspace-id': r.scope.workspaceA } });
  }
  assertNoNewRuns(beforeHistory, await r.accounting()); c.pass('successful_history_and_all_citations_zero_new_runs');

  // Update only this invocation's known, synthetic operator document. Every saved source must be rechecked,
  // including when the clicked citation is an unchanged OTHER document.
  const primary = documents.get(c.primaryId); assert.ok(primary);
  assert.ok(completed.every(q => q.citations.some(s => s.documentId === primary.id)));
  const changed = await call(1, 'change_new_synthetic_source', BASE + '/documents/' + primary.id, 200, { method: 'PATCH', body: {
    enterpriseId: a, expectedUpdatedAt: primary.updatedAt, content: primary.content + '\n版本三：使旧问题来源失效。' } });
  documents.set(primary.id, changed.data); await r.assertDocument(changed.data, 3); await r.assertOwnerAudit(primary.id, changed.correlationId);
  const beforeInvalidationReads = await r.accounting();
  for (const question of completed) {
    await call(1, 'changed_source_question_409', BASE + '/questions/' + question.id + qs, 409);
    for (const citation of question.citations) await call(1, 'any_changed_source_citation_409', BASE + '/questions/' + question.id
      + '/citations/' + citation.documentId + qs, 409);
  }
  const changedHistory = await call(1, 'changed_source_history_filtered', BASE + '/questions' + qs, 200);
  assert.ok(changedHistory.data.items.every(row => !completed.some(old => old.id === row.id)));
  c.pass('changed_source_blocks_old_question_and_every_citation');
  const inactive = await call(1, 'deactivate_only_own_new_source', BASE + '/documents/' + primary.id, 200, { method: 'PATCH', body: {
    enterpriseId: a, expectedUpdatedAt: changed.data.updatedAt, status: 'inactive' } });
  documents.set(primary.id, inactive.data); await r.assertDocument(inactive.data, 4); await r.assertOwnerAudit(primary.id, inactive.correlationId);
  for (const question of completed) {
    await call(1, 'inactive_source_question_404', BASE + '/questions/' + question.id + qs, 404);
    for (const citation of question.citations) await call(1, 'any_inactive_source_citation_404', BASE + '/questions/' + question.id
      + '/citations/' + citation.documentId + qs, 404);
  }
  const inactiveHistory = await call(1, 'inactive_source_history_filtered', BASE + '/questions' + qs, 200);
  assert.ok(inactiveHistory.data.items.every(row => !completed.some(old => old.id === row.id)));
  assertNoNewRuns(beforeInvalidationReads, await r.accounting()); c.pass('inactive_source_blocks_old_question_and_every_citation');
  report.syntheticEndState = 'Only this invocation primary source is inactive; old questions safely unreadable; no existing state restored';
}
