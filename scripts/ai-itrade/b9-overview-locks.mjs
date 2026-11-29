// Coordinator-only real PG/HTTP races on one synthetic assignment, restored exactly.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
assert.deepEqual(process.argv.slice(2), ['--execute']);
const { createB9TestHttp } = await import('./b9-test-http.mjs');
const { withTestDatabase } = await import('./test-database.mjs');
const h = await createB9TestHttp(), refs = JSON.parse(readFileSync(resolve(h.directory, 'B9-analysis-reference.json'), 'utf8'));
const slot = refs.slots[0], member = h.actor(2).id, marker = new Date(), params = [h.projectId, slot.enterpriseId, slot.recordId, member, marker];
const rows = async (query, args = []) => (await h.sql(query, args)).rows;
const where = 'project_id=$1 AND enterprise_id=$2 AND record_id=$3 AND member_id=$4';
const assignment = () => rows('SELECT created_at FROM ai_itrade_record_assignment WHERE ' + where, params.slice(0, 4));
const name = 'b9_overview_pause_' + randomUUID().replaceAll('-', ''), cid = h.invocation + '_race_after';
assert.match(name, /^[a-z0-9_]+$/); for (const id of [h.projectId, slot.enterpriseId, member, cid]) assert.match(id, /^[A-Za-z0-9_-]+$/);
let trigger = false, fn = false, ownAssignment = false, stage = 'preflight'; const checks = [];
const check = (name, pass) => { assert.ok(pass, name); checks.push({ name, status: 'PASS' }); };
async function add() {
  assert.equal((await assignment()).length, 0);
  assert.equal((await h.sql('INSERT INTO ai_itrade_record_assignment(project_id,enterprise_id,record_id,member_id,created_at) VALUES($1,$2,$3,$4,$5)', params)).rowCount, 1);
  ownAssignment = true;
}
async function remove(db) {
  const result = await db.query('DELETE FROM ai_itrade_record_assignment WHERE ' + where + ' AND created_at=$5', params);
  assert.equal(result.rowCount, 1); ownAssignment = false;
}
async function waitFor(sql, args = []) {
  for (let i = 0; i < 50; i++) {
    const result = await rows(sql, args); if (result.length) return result;
    await new Promise(resolve => setTimeout(resolve, 40));
  }
  throw new Error('Known PG wait not observed');
}
const overview = '/client/plugins/ai-itrade/business-overview?enterpriseId=' + slot.enterpriseId;
try {
  await h.login(2);
  const parent = await rows('SELECT owner_member_id,synthetic,status FROM ai_itrade_scoped_record WHERE id=$1 AND project_id=$2 AND enterprise_id=$3', [slot.recordId, h.projectId, slot.enterpriseId]);
  check('synthetic-nonowned-parent', parent.length === 1 && parent[0].synthetic && parent[0].status === 'active' && parent[0].owner_member_id !== member);
  stage = 'revoke-before-cohort-assignment-lock'; await add();
  await withTestDatabase(async db => {
    await db.query('BEGIN');
    try {
      await db.query('SELECT id FROM ai_itrade_scoped_record WHERE id=$1 FOR UPDATE', [slot.recordId]);
      const pending = h.client(2, 'race_before', overview, 403).then(value => ({ value }), error => ({ error }));
      await waitFor("SELECT pid FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock' AND query LIKE '%r.kind%' AND query LIKE '%FOR SHARE OF r%'");
      await remove(db); ownAssignment = true; await db.query('COMMIT'); ownAssignment = false;
      const result = await pending; assert.ok(!('error' in result));
      check('revoke-before-assignment-lock-fails-whole-overview-403', true);
    } catch (error) { await db.query('ROLLBACK'); throw error; }
  });
  stage = 'revoke-after-cohort-lock-waits-for-commit'; await add();
  await h.sql('CREATE FUNCTION public.' + name + "() RETURNS trigger LANGUAGE plpgsql AS $b9$ BEGIN IF NEW.module='ai-itrade-business' AND NEW.action='trade-document.overview-read' AND NEW.status='success' AND NEW.user_id='" + member
    + "' AND NEW.request_summary->>'projectId'='" + h.projectId + "' AND NEW.request_summary->>'enterpriseId'='" + slot.enterpriseId
    + "' AND NEW.request_summary->>'correlationId'='" + cid + "' THEN PERFORM pg_sleep(2); END IF; RETURN NEW; END; $b9$"); fn = true;
  await h.sql('CREATE TRIGGER ' + name + ' BEFORE INSERT ON public.audit_log FOR EACH ROW EXECUTE FUNCTION public.' + name + '()'); trigger = true;
  const pending = h.client(2, 'race_after', overview, 200);
  await waitFor("SELECT pid FROM pg_stat_activity WHERE datname=current_database() AND wait_event='PgSleep' AND query LIKE '%audit_log%'");
  const started = Date.now();
  const deletion = withTestDatabase(db => remove(db));
  await waitFor("SELECT pid FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock' AND query LIKE 'DELETE FROM ai_itrade_record_assignment%'");
  await pending; await deletion;
  check('assignment-delete-waits-for-success-audit-and-commit', Date.now() - started >= 300);
  await h.client(2, 'after_revoke_detail', '/client/plugins/ai-itrade/trade-documents/' + slot.recordId + '/analyses/' + slot.analysisId + '?enterpriseId=' + slot.enterpriseId, 403);
  check('next-request-cannot-read-revoked-assignment', true);
} catch { checks.push({ name: stage, status: 'FAIL' }); process.exitCode = 1; }
finally {
  try {
    if (trigger) await h.sql('DROP TRIGGER ' + name + ' ON public.audit_log');
    if (fn) await h.sql('DROP FUNCTION public.' + name + '()');
    if (ownAssignment) await withTestDatabase(db => remove(db));
    assert.equal((await assignment()).length, 0);
    check('temporary-assignment-and-trigger-removed', true);
  } catch { checks.push({ name: 'cleanup-required', status: 'FAIL' }); process.exitCode = 1; }
  const evidence = { status: checks.some(c => c.status === 'FAIL') ? 'FAIL' : 'PASS', checks, requests: h.requests, newModelRequests: 0 };
  writeFileSync(resolve(h.root, '.artifacts/itrade-test/B9-overview-locks.json'), JSON.stringify(evidence, null, 2) + '\n', { mode: 0o600 });
  console.log(JSON.stringify({ status: evidence.status, checks: checks.length, newModelRequests: 0 }));
}
