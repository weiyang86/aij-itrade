// ROOT ONLY. Default mode performs no imports of configuration, DB or HTTP runners.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadSources, parseOptions } from './b19-correction-contract.mjs';
import { assertCorrection, assertSource } from './b19-correction-assertions.mjs';

export async function runHttp(options) {
  if (!options.execute) return { status: 'NOT_RUN', reason: 'ROOT_EXCLUSIVE_EXPLICIT_EXECUTE_REQUIRED', database: 'NOT_RUN', liveHttp: 'NOT_RUN', modelRequests: 0 };
  const original = file => import(pathToFileURL(resolve(options.sourceRoot, 'scripts/ai-itrade', file)).href);
  const { createB9TestHttp } = await original('b9-test-http.mjs');
  const { withTestDatabase } = await original('test-database.mjs');
  const { temporaryAuditFault } = await original('b11-publication-acceptance/temporary.mjs');
  const h = await createB9TestHttp(), a = h.fixture.enterprises[0], b = h.fixture.enterprises[1];
  const s = loadSources(options);
  const base = '/client/plugins/ai-itrade/catalog-corrections/rows/', catalog = '/client/plugins/ai-itrade/industry-catalog';
  const q = '?enterpriseId=' + a.id, stamp = randomUUID().replaceAll('-', '').slice(0, 12);
  const checks = [], cleanup = [], restores = [], pass = name => checks.push({ name, status: 'PASS' });
  let stage = 'preflight', failure = null, batch, initial, fault;
  const input = (suffix, extra = {}) => ({ enterpriseId: a.id, idempotencyKey: 'b19:' + stamp + ':' + suffix, expectedAttempt: 0,
    documentCode: 'b19-' + stamp + '-' + suffix, title: 'B19 合成修正 ' + suffix,
    content: 'B19 合成资料 ' + stamp + ' ' + suffix + '，仅用于导入修正验收。', ...extra });
  const read = async (row, name, actor = 0, status = 200) => {
    const out = await h.client(actor, name, base + row.id + q, status);
    return status === 200 ? assertCorrection(s.decoder.decodeCorrectionDetail(out.data), { row, batchId: batch.id }) : out;
  };
  const post = async (row, name, body, expected = 201, actor = 0) => {
    const out = await h.client(actor, name, base + row.id, expected, { method: 'POST', body });
    if (out.response.status === 201) assertCorrection(s.decoder.decodeCorrectionResult(out.data), { row, batchId: batch.id, post: true });
    return out;
  };
  const sourcePath = (row, attempt) => base + row.id + '/attempts/' + attempt.id + '/source' + q;
  const snapshot = async () => (await h.sql(`SELECT to_jsonb(b)::text AS batch,
    (SELECT jsonb_agg(to_jsonb(r) ORDER BY r.row_number)::text FROM ai_itrade_industry_row r WHERE r.batch_id=b.id) AS rows
    FROM ai_itrade_industry_batch b WHERE b.id=$1::uuid`, [batch.id])).rows;
  const unchanged = async () => { assert.deepEqual(await snapshot(), initial); s.catalog.validateBatch((await h.client(0, 'original_reread_' + h.requests.length, catalog + '/batches/' + batch.id + q, 200)).data); };
  async function withoutPermission(permission, operation) {
    const grants = (await h.sql(`SELECT g.id,g.updated_at::text AS updated_at FROM client_workspace_membership m
      JOIN client_workspace_role_permission g ON g.role_id=m.role_id AND g.deleted_at IS NULL
      JOIN client_workspace_permission p ON p.id=g.permission_id AND p.code=$3 AND p.status='active' AND p.deleted_at IS NULL
      WHERE m.member_id=$1 AND m.workspace_id=$2 AND m.status='active' AND m.deleted_at IS NULL`, [h.actor(0).id, a.workspaceId, permission])).rows;
    assert.equal(grants.length, 1); const g = grants[0], marker = new Date().toISOString();
    const record = { name: permission, status: 'CLEANUP_REQUIRED' }; cleanup.push(record);
    assert.equal((await h.sql('UPDATE client_workspace_role_permission SET deleted_at=$2::timestamp WHERE id=$1 AND deleted_at IS NULL AND updated_at::text=$3', [g.id, marker, g.updated_at])).rowCount, 1);
    const restore = async () => { assert.equal((await h.sql('UPDATE client_workspace_role_permission SET deleted_at=NULL WHERE id=$1 AND deleted_at=$2::timestamp AND updated_at::text=$3', [g.id, marker, g.updated_at])).rowCount, 1); record.status = 'RESTORED_EXACT_PRETEST'; };
    restores.push(restore); await operation(); await restore(); restores.pop();
  }
  try {
    await h.anonymous('b19_ready', '/ready', 200); for (const actor of [0, 1, 2]) await h.login(actor);
    stage = 'original-import';
    const valid = input('original');
    const csv = 'documentCode,title,content\n' + Array.from({ length: 7 }, (_, i) => 'BAD CODE ' + i + ',原无效行,合成原输入 ' + i).join('\n') + '\n' + [valid.documentCode, valid.title, valid.content].join(',');
    batch = s.catalog.validateBatch((await h.client(0, 'b19_import', catalog + '/batches', 201, { method: 'POST', body: {
      enterpriseId: a.id, industry: 'sample-industry-1', theme: 'compliance', format: 'csv', csv, idempotencyKey: 'b19:' + stamp + ':batch' } })).data);
    assert.deepEqual([batch.importedRows, batch.invalidRows, batch.duplicateRows], [1, 7, 0]); initial = await snapshot();
    const [row, exhausted, concurrent, sameKey, rollback, duplicate, forbidden] = batch.rows.filter(r => r.status === 'invalid');
    assert.equal((await read(row, 'b19_empty')).attempts.length, 0);
    await h.client(0, 'b19_original_invalid_no_source', catalog + '/sources/' + row.id + q, 404);
    await h.client(0, 'b19_imported_not_correctable', base + batch.rows.at(-1).id + q, 409);
    pass('original-partial-batch-invalid-row-has-no-original-body-or-source-success-row-not-correctable');
    stage = 'failure-success-replay';
    const bad = input('failed', { documentCode: 'BAD CODE' });
    const failed = (await post(row, 'b19_failed', bad)).data; assert.equal(failed.attempts[0].status, 'failed'); assert.equal(failed.resolved, false);
    assert.equal((await h.sql('SELECT id FROM ai_knowledge_document WHERE document_code=$1', [bad.documentCode])).rowCount, 0);
    const good = input('success', { expectedAttempt: 1 });
    const saved = (await post(row, 'b19_success', good)).data, attempt = saved.attempts.at(-1);
    assert.equal(attempt.status, 'imported'); assert.equal(saved.attempts.length, 2);
    const replay = (await post(row, 'b19_replay', good)).data; assert.equal(replay.idempotentReplay, true); assert.deepEqual(replay.attempts, saved.attempts);
    await post(row, 'b19_changed_key_input', { ...good, title: good.title + ' changed' }, 409);
    await post(row, 'b19_resolved_new_key', input('after-success', { expectedAttempt: 2 }), 409);
    await post(forbidden, 'b19_forged_actor', { ...input('forged'), memberId: h.actor(1).id }, 400);
    await post(forbidden, 'b19_bad_expected_type', { ...input('bad-cas'), expectedAttempt: '0' }, 400);
    await post(forbidden, 'b19_transport_utf8_limit', input('oversize', { content: '测'.repeat(18000) }), 400);
    assert.equal((await read(forbidden, 'b19_transport_did_not_count')).attempts.length, 0);
    await unchanged(); pass('failed-then-success-exact-replay-changed-input-and-after-success-409-transport-errors-not-attempts');
    stage = 'max-three-and-concurrency';
    let firstExhausted;
    for (let i = 0; i < 3; i++) { const body = input('max' + i, { expectedAttempt: i, documentCode: 'BAD CODE' }); if (!i) firstExhausted = body; const out = (await post(exhausted, 'b19_max_' + i, body)).data; assert.equal(out.attempts.length, i + 1); assert.equal(out.resolved, false); }
    await post(exhausted, 'b19_max_fourth', input('fourth', { expectedAttempt: 3 }), 409);
    assert.equal((await post(exhausted, 'b19_max_replay', firstExhausted)).data.idempotentReplay, true);
    const race = await Promise.all([post(concurrent, 'b19_race_a', input('race-a'), [201, 409]), post(concurrent, 'b19_race_b', input('race-b'), [201, 409])]);
    assert.deepEqual(race.map(x => x.response.status).sort(), [201, 409]); assert.equal((await read(concurrent, 'b19_race_read')).attempts.length, 1);
    const same = input('same-key'), pair = await Promise.all([post(sameKey, 'b19_same_a', same), post(sameKey, 'b19_same_b', same)]);
    assert.deepEqual(pair[0].data.attempts, pair[1].data.attempts); assert.equal(pair.filter(x => x.data.idempotentReplay).length, 1);
    const dup = (await post(duplicate, 'b19_duplicate', input('dup', { content: good.content }))).data.attempts[0];
    assert.equal(dup.status, 'duplicate'); assert.equal(dup.documentId, attempt.documentId); assert.equal(dup.revision, attempt.revision);
    await unchanged(); pass('max-three-replay-before-limit-concurrent-CAS-one-winner-same-key-one-attempt-original-owner-dedup');
    stage = 'exact-original-version-reread';
    const detail = await read(row, 'b19_saved_reread');
    const source = assertSource((await h.client(0, 'b19_source', sourcePath(row, attempt), 200)).data, detail, attempt, good.content);
    await s.decoder.decodeCorrectionSource(source, { rowId: row.id, batchId: batch.id, attempt });
    const originalPath = '/client/plugins/ai-itrade/enterprise-knowledge/documents/' + attempt.documentId;
    const version = (await h.client(0, 'b19_owner_version', originalPath + '/versions/' + attempt.revision + q, 200)).data;
    assert.equal(version.documentId, attempt.documentId); assert.equal(version.revision, attempt.revision); assert.equal(version.content, source.content); assert.equal(version.title, source.title);
    await h.login(0, true); assert.deepEqual((await read(row, 'b19_relogin')).attempts, saved.attempts);
    h.persist('B19-corrections-reference.json', { batchId: batch.id, rowId: row.id, attemptId: attempt.id, input: good, unresolvedRowId: forbidden.id });
    pass('original-knowledge-document-exact-immutable-version-checksum-and-relogin-reread');
    stage = 'scope-and-current-permission-denials';
    await h.anonymous('b19_anonymous_get', base + row.id + q, 401);
    await h.anonymous('b19_anonymous_post', base + forbidden.id, 401, { method: 'POST', body: input('anon') });
    await h.client(0, 'b19_cross_enterprise_get', base + row.id + '?enterpriseId=' + b.id, 403);
    await post(forbidden, 'b19_cross_enterprise_post', { ...input('cross'), enterpriseId: b.id }, 403);
    await read(row, 'b19_cross_user_get', 1, 404); await post(forbidden, 'b19_cross_user_post', input('user'), 404, 1);
    await h.client(1, 'b19_cross_user_source', sourcePath(row, attempt), 404);
    await read(row, 'b19_no_manage_get', 2, 403); await post(forbidden, 'b19_no_manage_post', input('manage'), 403, 2);
    await withoutPermission('workspace.knowledge.manage', async () => { await read(row, 'b19_revoked_get', 0, 403); await post(row, 'b19_revoked_replay', good, 403); await h.client(0, 'b19_revoked_source', sourcePath(row, attempt), 403); });
    await withoutPermission('plugin.ai-itrade.enterprise.operate', async () => { await read(row, 'b19_view_without_operate'); await post(forbidden, 'b19_no_operate_post', input('operate'), 403); });
    pass('anonymous-cross-enterprise-cross-user-no-manage-current-manage-revocation-and-no-operate-denied');
    stage = 'original-gate-audit-rollback';
    const rollbackInput = input('rollback'), cid = h.invocation + '_b19_audit_fail';
    fault = temporaryAuditFault(withTestDatabase, [cid], cleanup); await fault.install();
    await post(rollback, 'b19_audit_fail', rollbackInput, 503); await fault.remove(); fault = null;
    assert.equal((await read(rollback, 'b19_rollback_reread')).attempts.length, 0);
    assert.equal((await h.sql('SELECT id FROM ai_knowledge_document WHERE document_code=$1', [rollbackInput.documentCode])).rowCount, 0);
    assert.equal((await h.sql('SELECT v.document_id FROM ai_knowledge_document_version v JOIN ai_knowledge_document d ON d.id=v.document_id WHERE d.document_code=$1', [rollbackInput.documentCode])).rowCount, 0);
    assert.equal((await h.sql("SELECT id FROM audit_log WHERE status='success' AND request_summary->>'correlationId'=$1", [cid])).rowCount, 0);
    assert.equal((await h.sql('SELECT id FROM ai_itrade_catalog_correction_attempt WHERE row_id=$1::uuid', [rollback.id])).rowCount, 0);
    await unchanged(); pass('original-gate-audit-failure-rolls-back-attempt-knowledge-version-and-all-success-audits');
    stage = 'inactive-original-source';
    // Only this invocation's newly-created synthetic document is changed through its original owner.
    const current = (await h.client(0, 'b19_before_inactive', originalPath + q, 200)).data;
    await h.client(0, 'b19_deactivate', originalPath, 200, { method: 'PATCH', body: { enterpriseId: a.id, expectedUpdatedAt: current.updatedAt, status: 'inactive' } });
    const inactive = (await h.client(0, 'b19_inactive_current', originalPath + q, 200)).data;
    const state = { name: 'new-synthetic-document-status', status: 'CLEANUP_REQUIRED' }; cleanup.push(state);
    const restoreSource = async () => { await h.client(0, 'b19_restore_source', originalPath, 200, { method: 'PATCH', body: { enterpriseId: a.id, expectedUpdatedAt: inactive.updatedAt, status: 'active' } }); state.status = 'RESTORED_ACTIVE_BY_ORIGINAL_OWNER_NEW_VERSION'; };
    restores.push(restoreSource);
    await read(row, 'b19_inactive_detail', 0, 404); await post(row, 'b19_inactive_replay', good, 404);
    await h.client(0, 'b19_inactive_source', sourcePath(row, attempt), 404);
    await restoreSource(); restores.pop(); await unchanged();
    pass('inactive-original-source-denies-detail-idempotent-replay-and-source-with-original-row-and-counts-unchanged');
  } catch (e) { failure = { stage, reason: e.name }; }
  finally {
    try { await fault?.remove(); } catch { failure = { stage: 'audit-fault-cleanup', reason: 'CLEANUP_FAILED' }; }
    for (const restore of restores.reverse()) { try { await restore(); } catch { failure = { stage: 'state-cleanup', reason: 'CLEANUP_FAILED' }; } }
  }
  const result = { status: failure ? 'FAIL' : 'PASS', ...(failure ?? {}), checks, requests: h.requests, cleanup,
    temporaryFaultsRemoved: cleanup.filter(x => x.name === 'cid-scoped-audit-fault').every(x => x.status === 'REMOVED_EXACT'),
    temporaryPermissionsExactlyRestored: cleanup.filter(x => x.name?.startsWith('workspace.') || x.name?.startsWith('plugin.')).every(x => x.status === 'RESTORED_EXACT_PRETEST'),
    syntheticDocumentStateRestored: cleanup.filter(x => x.name === 'new-synthetic-document-status').every(x => x.status === 'RESTORED_ACTIVE_BY_ORIGINAL_OWNER_NEW_VERSION'),
    modelRequests: 0 };
  writeFileSync(resolve(h.root, '.artifacts/itrade-test/B19-corrections-http.json'), JSON.stringify(result, null, 2) + '\n', { mode: 0o600 });
  return result;
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try { const result = await runHttp(parseOptions(process.argv.slice(2), true)); console.log(JSON.stringify({ ...result, requests: result.requests?.length, checks: result.checks?.length, cleanup: undefined })); if (result.status === 'FAIL') process.exitCode = 1; }
  catch (e) { console.error(JSON.stringify({ status: 'FAIL', stage: 'root-preflight', reason: e.code === 'B19_PRODUCTION_SOURCE_NOT_READY' ? e.code : e.name, modelRequests: 0 })); process.exitCode = 1; }
}
