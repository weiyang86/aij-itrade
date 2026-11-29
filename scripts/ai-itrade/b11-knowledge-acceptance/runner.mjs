import assert from 'node:assert/strict';
import { ARTIFACT, LIMITS, NOT_RUN, assertBudget, assertNoNewRuns, failureCode, safeRequest } from './plan.mjs';
import { runCrud } from './crud.mjs';
import { runQuestions } from './questions.mjs';

export async function runAcceptance(runtime, options) {
  const report = { status: 'FAIL', artifact: ARTIFACT, evidenceKind: runtime.evidenceKind,
    crud: 'NOT_RUN', questions: 'NOT_RUN', sourceIds: [], questionIds: [], checks: [], notConnected: [],
    notRun: [...NOT_RUN], compensation: 'NOT_NEEDED_NO_EXISTING_ROWS_MUTATED', requests: [] };
  const context = { r: runtime, report, documents: new Map(), questionsRequested: options.questions, stage: 'preflight', sequence: 0,
    pass(name) { report.checks.push({ name, status: 'PASS' }); },
    name(label) { assert.match(label, /^[a-z0-9_]+$/); return 'k_' + (++this.sequence) + '_' + label; },
  };
  try {
    await runtime.preflight(options);
    report.before = await runtime.accounting(); assertBudget(report.before, options.questions ? LIMITS.questions : 0);
    await runCrud(context);
    report.crud = report.notConnected.length ? 'INCOMPLETE' : 'PASS';
    const beforeQuestions = await runtime.accounting(); assertNoNewRuns(report.before, beforeQuestions);
    assert.equal(beforeQuestions.attempted, report.before.attempted);
    context.pass('crud_and_empty_search_zero_model_requests');
    if (options.questions) {
      if (report.crud !== 'PASS') {
        report.notRun.push('三主题问答：CRUD/历史/导入接线未全部通过，不发送真实请求');
        report.questions = 'NOT_RUN_PREREQUISITE';
      } else {
        context.stage = 'original_agent_ready'; await runtime.questionsReady();
        await runQuestions(context); report.questions = 'PASS';
      }
    }
    report.after = await runtime.accounting(); assertBudget(report.after);
    if (!options.questions) { assertNoNewRuns(report.before, report.after); assert.equal(report.after.attempted, report.before.attempted); }
    assert.ok(report.after.reservations - report.before.reservations <= (options.questions ? LIMITS.questions : 0));
    assert.ok(report.after.attempted - report.before.attempted <= (options.questions ? LIMITS.questions : 0));
    await runtime.assertUnknownPreserved(report.before);
    await runtime.assertGateAudits(runtime.h.requests);
    context.pass('original_cid_and_gate_denial_audits');
    report.status = report.notConnected.length ? 'INCOMPLETE'
      : options.questions ? 'CHECKS_VERIFIED_OWNER_CHECK_PENDING' : 'CRUD_VERIFIED_QUESTIONS_NOT_RUN';
  } catch (error) {
    report.failure = { stage: context.stage, code: failureCode(error) };
    if (error?.code === 'NOT_CONNECTED' && error.surface) report.notConnected.push(error.surface);
    if (report.crud === 'NOT_RUN') report.crud = error?.code === 'NOT_CONNECTED' ? 'INCOMPLETE' : 'FAIL';
    else if (options.questions && report.questions === 'NOT_RUN') report.questions = error?.code === 'NOT_CONNECTED' ? 'INCOMPLETE' : 'FAIL';
    report.status = error?.code === 'NOT_CONNECTED' ? 'INCOMPLETE' : 'FAIL';
    // No HTTP cleanup after any failure/429. Only newly-created synthetic rows were touched.
    // Failed/pending runs and their original reservations remain owned by the original runtime.
    if (report.before) {
      try { report.after = await runtime.accounting(); assertBudget(report.after); }
      catch { report.accountingAfterFailure = 'UNAVAILABLE_OR_REJECTED'; report.status = 'FAIL'; }
    }
  }
  report.requests = runtime.h.requests.map(safeRequest);
  report.sourceIds = [...context.documents.keys()];
  return report;
}
