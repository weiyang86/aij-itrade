// Root-only supplemental real HTTP checks. Every mutation uses the original target guard.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
assert.deepEqual(process.argv.slice(2), ['--execute']);
const { createB9TestHttp } = await import('./b9-test-http.mjs');
const { withTestDatabase } = await import('./test-database.mjs');
const h = await createB9TestHttp(), a = h.fixture.enterprises[0], actor = h.actor(1).id;
const base = '/client/plugins/ai-itrade/enterprise-knowledge', qs = '?' + new URLSearchParams({ enterpriseId: a.id });
const rows = async (sql, parameters = []) => (await h.sql(sql, parameters)).rows;
const checks = [], cleanup = [], pass = name => checks.push({ name, status: 'PASS' });
let stage = 'preflight';
try {
  await h.anonymous('ready', '/ready', 200); await h.login(1);
  const [reference] = await rows('SELECT id FROM ai_knowledge_question WHERE ai_run_id=$1 AND member_id=$2', ['148b7481-3f9f-497f-9d9a-d5e3d0f62d01', actor]);
  assert.ok(reference);
  await h.client(1, 'native_answer', base + '/questions/' + reference.id + qs, 200);
  await h.client(1, 'generic_evaluation_private_404', '/client/ai/knowledge/evaluations', 404, { method: 'POST',
    headers: { 'x-aij-workspace-id': a.workspaceId }, body: { questionId: reference.id, runKey: 'b11_private_denial', caseKey: 'private_question' } });
  pass('generic_evaluation_cannot_copy_application_question');
  for (const permission of ['workspace.knowledge.query', 'workspace.knowledge.manage']) {
    stage = 'revoke_' + permission;
    const [g] = await rows(`SELECT g.id,g.updated_at::text AS updated_at FROM client_workspace_membership m
      JOIN client_workspace_role_permission g ON g.role_id=m.role_id AND g.deleted_at IS NULL
      JOIN client_workspace_permission p ON p.id=g.permission_id AND p.code=$3 AND p.status='active' AND p.deleted_at IS NULL
      WHERE m.member_id=$1 AND m.workspace_id=$2 AND m.status='active' AND m.deleted_at IS NULL`, [actor, a.workspaceId, permission]);
    assert.ok(g); const marker = new Date().toISOString(); let removed = false;
    try {
      assert.equal((await h.sql('UPDATE client_workspace_role_permission SET deleted_at=$2::timestamp WHERE id=$1 AND deleted_at IS NULL AND updated_at::text=$3', [g.id, marker, g.updated_at])).rowCount, 1); removed = true;
      await h.client(1, 'revoked_' + permission.split('.').at(-1), permission.endsWith('query') ? base + '/questions/' + reference.id + qs : base + '/documents' + qs, 403);
    } finally {
      if (removed) {
        assert.equal((await h.sql('UPDATE client_workspace_role_permission SET deleted_at=NULL WHERE id=$1 AND deleted_at=$2::timestamp AND updated_at::text=$3', [g.id, marker, g.updated_at])).rowCount, 1);
        cleanup.push({ name: permission, status: 'RESTORED_EXACT_PRETEST' });
      }
    }
    pass('current_' + permission + '_revocation_403');
  }
  stage = 'inactive_membership';
  const [m] = await rows("SELECT id,updated_at::text AS updated_at FROM client_workspace_membership WHERE workspace_id=$1 AND member_id=$2 AND status='active' AND deleted_at IS NULL AND disabled_at IS NULL AND removed_at IS NULL", [a.workspaceId, actor]);
  assert.ok(m); const marker = new Date().toISOString(); let suspended = false;
  try {
    assert.equal((await h.sql("UPDATE client_workspace_membership SET status='suspended',updated_at=$2::timestamp WHERE id=$1 AND status='active' AND updated_at::text=$3", [m.id, marker, m.updated_at])).rowCount, 1); suspended = true;
    await h.client(1, 'suspended_question', base + '/questions/' + reference.id + qs, 403);
    await h.client(1, 'suspended_documents', base + '/documents' + qs, 403);
  } finally {
    if (suspended) {
      assert.equal((await h.sql("UPDATE client_workspace_membership SET status='active',updated_at=$3::timestamp WHERE id=$1 AND status='suspended' AND updated_at=$2::timestamp", [m.id, marker, m.updated_at])).rowCount, 1);
      cleanup.push({ name: 'membership', status: 'RESTORED_EXACT_PRETEST' });
    }
  }
  pass('inactive_member_denied_each_request');
  stage = 'seven_day_original_owner';
  const nonce = 'b11expiry' + randomUUID().replaceAll('-', '');
  const created = (await h.client(1, 'fresh_expiry_no_evidence', base + '/questions', 201, { method: 'POST', body: { enterpriseId: a.id, query: nonce, idempotencyKey: nonce } })).data;
  assert.equal(created.status, 'refused'); assert.equal(created.answer, null);
  const [fresh] = await rows('SELECT created_at::text AS created_at,ai_run_id FROM ai_knowledge_question WHERE id=$1 AND member_id=$2', [created.id, actor]);
  assert.ok(fresh); assert.equal(fresh.ai_run_id, null);
  // Advance only this newly-created synthetic refusal, never a historical paid Run.
  assert.equal((await h.sql("UPDATE ai_knowledge_question SET created_at=(CURRENT_TIMESTAMP AT TIME ZONE 'UTC')-interval '8 days' WHERE id=$1 AND member_id=$2 AND ai_run_id IS NULL AND created_at::text=$3", [created.id, actor, fresh.created_at])).rowCount, 1);
  await h.client(1, 'expired_original_410', base + '/questions/' + created.id + qs, 410);
  const require = createRequire(resolve(h.root, 'apps/api/package.json'));
  require('ts-node').register({ project: resolve(h.root, 'apps/api/tsconfig.json'), transpileOnly: true });
  const { PrismaClient } = require('@prisma/client');
  const { AiKnowledgeService } = require(resolve(h.root, 'apps/api/src/plugins/aij-ai/ai-knowledge.service.ts'));
  await withTestDatabase(async (db, _identity, values) => {
    const expired = (await db.query("SELECT id FROM ai_knowledge_question WHERE content_purged_at IS NULL AND created_at <= (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')-interval '7 days'")).rows;
    assert.deepEqual(expired.map(row => row.id), [created.id], 'Original global purge may touch only this new synthetic expiry case');
    const prisma = new PrismaClient({ datasources: { db: { url: values.TEST_DATABASE_URL } } });
    try { assert.equal((await AiKnowledgeService.prototype.cleanExpiredQuestions.call({ prisma }, new Date())).count, 1); }
    finally { await prisma.$disconnect(); }
    const [row] = (await db.query('SELECT query,answer,citations,content_purged_at,ai_run_id FROM ai_knowledge_question WHERE id=$1', [created.id])).rows;
    assert.equal(row.query, ''); assert.equal(row.answer, null); assert.equal(row.citations, null); assert.ok(row.content_purged_at); assert.equal(row.ai_run_id, null);
  });
  await h.client(1, 'purged_original_410', base + '/questions/' + created.id + qs, 410);
  pass('new_synthetic_expiry_410_original_purge_scrubs_content');
  await h.client(1, 'valid_answer_survives_other_expiry', base + '/questions/' + reference.id + qs, 200);
  pass('unrelated_native_answer_preserved');
  const result = { status: 'PASS', checks, cleanup, requests: h.requests, expiredQuestionId: created.id, nativeQuestionId: reference.id,
    inferenceRequests: 0, scheduledCleanupTimer: 'NOT_WAITED; invoked exact original cleanup implementation under guarded real DB' };
  writeFileSync(resolve(h.root, '.artifacts/itrade-test/B11-knowledge-denials.json'), JSON.stringify(result, null, 2) + '\n', { mode: 0o600 });
  console.log(JSON.stringify({ status: 'PASS', checks: checks.length, requests: h.requests.length, inferenceRequests: 0 }));
} catch (error) {
  writeFileSync(resolve(h.root, '.artifacts/itrade-test/B11-knowledge-denials-failed.json'), JSON.stringify({ status: 'FAIL', stage, error: error.code ?? error.message, checks, cleanup, requests: h.requests }, null, 2) + '\n', { mode: 0o600 });
  console.error(JSON.stringify({ status: 'FAIL', stage, error: error.code ?? error.message })); process.exitCode = 1;
}
