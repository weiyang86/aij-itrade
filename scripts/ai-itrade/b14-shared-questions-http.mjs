// Root-only real published-source lifecycle. Exactly two intended charged runs;
// refusal, history, replacement and withdrawal reuse original retained records.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createB9TestHttp } from './b9-test-http.mjs';
const resume = process.argv[3] === '--resume-withdrawn';
assert.deepEqual(process.argv.slice(2), resume ? ['--execute', '--resume-withdrawn'] : ['--execute']);
const h = await createB9TestHttp(), a = h.fixture.enterprises[0];
const base = '/client/plugins/ai-itrade/shared-knowledge-questions', share = '/client/plugins/ai-itrade/knowledge-sharing';
const kb = '/client/plugins/ai-itrade/enterprise-knowledge', qs = '?enterpriseId=' + a.id;
let marker = 'b14shared' + randomUUID().replaceAll('-', '').slice(0, 10);
const query = 'solar battery warranty';
const content = 'Pure synthetic software test. Solar battery warranty lasts ten years. Solar battery repairs take five days. No real customer data or legal conclusion.';
const checks = [], cleanup = [], runEvidence = [];
const previousRequests = [], retainedFailures = [];
let stage = 'ready', document, publication;
const pass = name => checks.push({ name, status: 'PASS' });
const post = async (actor, name, path, body, expected = 201) => (await h.client(actor, name, path, expected,
  { method: 'POST', body: { enterpriseId: a.id, ...body } })).data;
const rows = async (sql, args = []) => (await h.sql(sql, args)).rows;
const budget = () => JSON.parse(execFileSync(process.execPath, ['scripts/ai-itrade/b14-model-configuration.mjs', 'plan'], { encoding: 'utf8' }));
async function revoke(actor, code, operation) {
  const [g] = await rows(`SELECT g.id,g.updated_at::text AS stamp FROM client_workspace_membership m
    JOIN client_workspace_role_permission g ON g.role_id=m.role_id AND g.deleted_at IS NULL
    JOIN client_workspace_permission p ON p.id=g.permission_id AND p.code=$3 AND p.status='active' AND p.deleted_at IS NULL
    WHERE m.member_id=$1 AND m.workspace_id=$2 AND m.status='active' AND m.deleted_at IS NULL`, [h.actor(actor).id, a.workspaceId, code]);
  assert.ok(g); const time = new Date().toISOString(); let changed = false;
  try {
    assert.equal((await h.sql('UPDATE client_workspace_role_permission SET deleted_at=$2::timestamp WHERE id=$1 AND deleted_at IS NULL AND updated_at::text=$3', [g.id, time, g.stamp])).rowCount, 1);
    changed = true; await operation();
  } finally { if (changed) {
    assert.equal((await h.sql('UPDATE client_workspace_role_permission SET deleted_at=NULL WHERE id=$1 AND deleted_at=$2::timestamp AND updated_at::text=$3', [g.id, time, g.stamp])).rowCount, 1);
    cleanup.push('exact-pretest-grant-' + actor + '-' + code);
  } }
}
async function publish(document, revision, label) {
  let r = await post(0, label + '_apply', share + '/requests', { documentId: document.id, sourceRevision: revision,
    purpose: 'B14 synthetic shared warranty source only', idempotencyKey: marker + label });
  r = await post(1, label + '_approve', share + '/requests/' + r.id + '/decision', { expectedRevision: r.revision, decision: 'approve', reason: 'Independent synthetic reviewer checked this exact version.' });
  return post(0, label + '_publish', share + '/requests/' + r.id + '/publish', { expectedRevision: r.revision, idempotencyKey: marker + label + 'publish' });
}
async function generate(publication, label) {
  const plan = budget(); assert.equal(plan.status, 'PASS'); assert.equal(plan.nextRequestFits, true);
  let answer = await post(1, label, base + '/questions', { publicationId: publication.id, question: query, idempotencyKey: marker + label });
  for (let n = 0; ['queued', 'running'].includes(answer.question.status) && n < 12; n++) {
    await new Promise(resolve => setTimeout(resolve, 500));
    answer = (await h.client(1, label + '_settle_' + n, base + '/questions/' + answer.question.id + qs, 200)).data;
  }
  assert.equal(answer.question.status, 'answered', 'real supplier must answer, no fixed fallback');
  assert.equal(answer.source.id, publication.id); assert.ok(answer.question.answer.length > 0);
  const [run] = await rows(`SELECT q.id AS question_id,q.ai_run_id AS run_id,q.trace_id,q.runtime_job_id,q.application_context->'publishedSource' AS binding,
    r.status,r.budget_status,t.prompt_tokens,t.completion_tokens FROM ai_knowledge_question q
    JOIN ai_agent_run r ON r.id=q.ai_run_id JOIN ai_execution_trace t ON t.id=q.trace_id
    WHERE q.id=$1 AND q.member_id=$2 AND q.application_code='ai-itrade'`, [answer.question.id, h.actor(1).id]);
  assert.ok(run?.run_id && run.trace_id && run.runtime_job_id); assert.equal(run.status, 'succeeded');
  assert.equal(run.binding.publicationId, publication.id); runEvidence.push(run); return answer;
}
try {
  await h.anonymous('ready', '/ready', 200); for (const actor of [0, 1, 2, 4]) await h.login(actor);
  if (!resume) {
  await h.anonymous('shared_anon', base + '/sources' + qs, 401);
  await h.client(4, 'shared_cross_enterprise', base + '/sources' + qs, 403);
  await h.client(1, 'shared_forged_enterprise', base + '/sources?enterpriseId=' + randomUUID(), 403);
  stage = 'real-source-and-first-answer';
  document = (await h.client(0, 'shared_create_original', kb + '/documents', 201, { method: 'POST', body: {
    enterpriseId: a.id, documentCode: marker, title: 'B14 synthetic shared warranty', content } })).data;
  publication = await publish(document, 1, 'shared_v1');
  const sources = (await h.client(2, 'shared_query_member_directory', base + '/sources' + qs + '&page=1&pageSize=20', 200)).data;
  assert.ok(sources.items.some(s => s.id === publication.publication.id)); assert.equal(sources.page, 1);
  await revoke(2, 'workspace.ai.execute', async () => {
    await h.client(2, 'query_only_still_reads_sources', base + '/sources' + qs, 200);
    await post(2, 'query_no_execute', base + '/questions', { publicationId: publication.publication.id, question: query, idempotencyKey: marker + 'denied' }, 403);
  });
  const first = await generate(publication.publication, 'shared_real_v1'), firstId = first.question.id;
  for (const actor of [0, 2]) await h.client(actor, 'shared_cross_user_' + actor, base + '/questions/' + firstId + qs, 404);
  const original = (await h.client(1, 'shared_exact_source_v1', base + '/questions/' + firstId + '/source' + qs, 200)).data;
  assert.equal(original.original.content, content); assert.equal(original.original.sourceState, 'PUBLISHED_VERSION');
  for (const l of original.original.locations) assert.equal(original.original.content.slice(l.start, l.end), l.text);
  const firstExport = (await h.client(1, 'shared_exact_export_v1', base + '/questions/' + firstId + '/export' + qs, 200)).data;
  assert.equal(firstExport.answer, first.question.answer); assert.equal(firstExport.source.id, publication.publication.id);
  await post(1, 'shared_same_key_mismatch', base + '/questions', { publicationId: publication.publication.id, question: 'solar battery repair', idempotencyKey: marker + 'shared_real_v1' }, 409);
  assert.equal((await post(1, 'shared_same_key_replay', base + '/questions', { publicationId: publication.publication.id,
    question: '  solar battery warranty  ', idempotencyKey: marker + 'shared_real_v1' })).question.id, firstId);
  const history = (await h.client(1, 'shared_history_nonempty', base + '/questions' + qs + '&pageSize=1', 200)).data;
  assert.ok(history.total >= 1); assert.equal(history.items[0].question.id, firstId);
  assert.deepEqual((await h.client(1, 'shared_history_empty_page', base + '/questions' + qs + '&page=10000&pageSize=1', 200)).data.items, []);
  stage = 'private-draft-and-current-rights';
  document = (await h.client(0, 'shared_private_v2', kb + '/documents/' + document.id, 200, { method: 'PATCH', body: {
    enterpriseId: a.id, expectedUpdatedAt: document.updatedAt, content: content + '\nPrivate unapproved revision two.' } })).data;
  assert.equal((await h.client(1, 'shared_private_draft_preserves_answer', base + '/questions/' + firstId + qs, 200)).data.question.answer, first.question.answer);
  assert.equal((await h.client(1, 'shared_private_draft_preserves_source', base + '/questions/' + firstId + '/source' + qs, 200)).data.original.content, content);
  await revoke(1, 'workspace.knowledge.query', async () => {
    await h.client(1, 'shared_revoked_answer', base + '/questions/' + firstId + qs, 403);
    await h.client(1, 'shared_revoked_export', base + '/questions/' + firstId + '/export' + qs, 403);
  });
  await post(0, 'shared_v1_withdraw', share + '/requests/' + publication.id + '/withdraw', { expectedRevision: publication.revision,
    idempotencyKey: marker + 'withdraw', reason: 'Synthetic live withdrawal protects an actual answered result.' });
  for (const [name, path] of [['answer', ''], ['source', '/source'], ['export', '/export']]) await h.client(1, 'shared_withdrawn_' + name, base + '/questions/' + firstId + path + qs, 404);
  await h.client(1, 'shared_withdrawn_original_application', kb + '/questions/' + firstId + qs, 404);
  await h.client(1, 'shared_generic_workspace_is_not_bypass', '/client/ai/knowledge/questions/' + firstId, 404,
    { headers: { 'x-aij-workspace-id': a.workspaceId } });
  } else {
    // Recover only the exact original successful run and already-withdrawn source;
    // never rerun paid admission to get past a harness header mistake.
    const prior = JSON.parse(readFileSync(resolve(h.directory, 'B14-shared-http-failure.json'), 'utf8'));
    assert.ok(['private-draft-and-current-rights', 'replacement-and-final-preview'].includes(prior.stage)); assert.equal(prior.actualRuns.length, 1);
    if (prior.stage === 'private-draft-and-current-rights') for (const name of ['shared_private_draft_preserves_answer', 'shared_private_draft_preserves_source', 'shared_withdrawn_answer',
      'shared_withdrawn_source', 'shared_withdrawn_export', 'shared_withdrawn_original_application']) assert.equal(prior.requests.find(r => r.name === name)?.pass, true);
    const run = prior.actualRuns[0];
    const [saved] = await rows(`SELECT d.id,d.document_code,d.title,d.content,d.updated_at FROM ai_knowledge_document d
      JOIN ai_itrade_knowledge_share_publication p ON p.document_id=d.id
      WHERE d.id=$1 AND d.workspace_id=$2 AND d.created_by_member_id=$3 AND d.revision=2 AND d.status='active' AND d.deleted_at IS NULL
        AND p.id=$4::uuid AND p.status='withdrawn' AND NOT p.current`, [run.binding.documentId, a.workspaceId, h.actor(0).id, run.binding.publicationId]);
    assert.ok(saved);
    // Use the original serializer's UTC optimistic token, never node-postgres'
    // local-zone Date interpretation of a timestamp-without-time-zone column.
    document = (await h.client(0, 'shared_resume_original_document', kb + '/documents/' + saved.id + qs, 200)).data;
    marker = saved.document_code; assert.match(marker, /^b14shared[a-f0-9]{10}$/);
    await h.client(1, 'shared_generic_correct_workspace_header', '/client/ai/knowledge/questions/' + run.question_id, 404,
      { headers: { 'x-aij-workspace-id': a.workspaceId } });
    runEvidence.push(run); previousRequests.push(...prior.requests.filter(r => r.pass)); retainedFailures.push(...prior.requests.filter(r => !r.pass)); cleanup.push(...prior.cleanup);
    if (prior.stage === 'replacement-and-final-preview') {
      const [current] = await rows("SELECT request_id FROM ai_itrade_knowledge_share_publication WHERE document_id=$1 AND source_revision=2 AND current AND status='published'", [saved.id]);
      assert.ok(current); publication = (await h.client(0, 'shared_resume_live_v2_request', share + '/requests/' + current.request_id + qs, 200)).data;
    }
  }
  pass('actual_shared_answer_exact_citation_export_idempotency_private_draft_and_withdrawal');
  stage = 'replacement-and-final-preview';
  if (!publication) publication = await publish(document, 2, 'shared_v2');
  const beforeRefusal = budget().budget.cumulativeSlots;
  const refusal = await post(1, 'shared_refusal_v2', base + '/questions', { publicationId: publication.publication.id,
    question: 'zebra aerospace unrelated', idempotencyKey: marker + 'refusal' });
  assert.equal(refusal.question.status, 'refused'); assert.equal(budget().budget.cumulativeSlots, beforeRefusal);
  document = (await h.client(0, 'shared_private_v3', kb + '/documents/' + document.id, 200, { method: 'PATCH', body: {
    enterpriseId: a.id, expectedUpdatedAt: document.updatedAt, content: content + '\nApproved source revision three after independent review.' } })).data;
  publication = await publish(document, 3, 'shared_v3');
  await h.client(1, 'shared_replaced_refusal_denied', base + '/questions/' + refusal.question.id + qs, 404);
  await h.client(1, 'shared_replaced_original_application_denied', kb + '/questions/' + refusal.question.id + qs, 404);
  const final = await generate(publication.publication, 'shared_real_v3');
  await h.login(1, true);
  assert.equal((await h.client(1, 'shared_relogin_history', base + '/questions/' + final.question.id + qs, 200)).data.question.id, final.question.id);
  assert.equal((await h.client(1, 'shared_relogin_source', base + '/questions/' + final.question.id + '/source' + qs, 200)).data.source.sourceRevision, 3);
  const exported = (await h.client(1, 'shared_relogin_export', base + '/questions/' + final.question.id + '/export' + qs, 200)).data;
  assert.equal(exported.source.sourceRevision, 3);
  const audit = await rows("SELECT count(*)::int AS n FROM audit_log WHERE user_id=$1 AND module='aij-ai' AND resource_id=ANY($2::text[]) AND status='success'",
    [h.actor(1).id, runEvidence.map(r => r.question_id)]); assert.ok(audit[0].n >= 6);
  pass('replacement_refusal_has_no_charge_and_final_real_version_relogin_audit');
  const evidence = { status: 'PASS', checks, cleanup, requests: [...previousRequests, ...h.requests], retainedHarnessFailures: retainedFailures,
    correctedOriginalWorkspaceHeader: resume, enterpriseId: a.id, documentId: document.id,
    requestId: publication.id, publicationId: publication.publication.id, questionId: final.question.id, readerActor: 1,
    exactSourceRevision: 3, actualRuns: runEvidence, intendedNewInferenceRequests: 2, realHttp: true };
  h.persist('B14-shared-reference.json', evidence);
  writeFileSync(resolve(h.root, '.artifacts/itrade-test/B14-shared-http.json'), JSON.stringify(evidence, null, 2) + '\n', { mode: 0o600 });
  console.log(JSON.stringify({ status: 'PASS', requests: h.requests.length, actualRuns: runEvidence.length, questionId: final.question.id }));
} catch (e) {
  const failure = { status: 'FAIL', stage, requests: [...previousRequests, ...h.requests], retainedHarnessFailures: retainedFailures, actualRuns: runEvidence, cleanup };
  h.persist('B14-shared-http-failure-' + h.invocation + '.json', failure);
  h.persist('B14-shared-http-failure.json', failure);
  console.error(JSON.stringify({ status: 'FAIL', stage, reason: e.code ?? e.message?.split('\n')[0] })); process.exitCode = 1;
}
