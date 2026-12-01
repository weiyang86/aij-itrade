// Root-only controlled synthetic-state revalidation; exact initial active rows restored with CAS.
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createB9TestHttp } from './b9-test-http.mjs';
import { createB16RootHttp } from './b16-root-http.mjs';
assert.deepEqual(process.argv.slice(2), ['--execute']);
const h = await createB9TestHttp(), admin = await createB16RootHttp(), a = h.fixture.enterprises[0];
const item = JSON.parse(readFileSync(resolve(h.directory, 'B17-pdf-reference.json'), 'utf8')).imports[0];
const base = '/client/ai-itrade/trade-pdf-imports', qs = '?enterpriseId=' + a.id, checks = [], cleanup = [];
const mark = new Date(), pass = name => checks.push({ name, status: 'PASS', evidence: 'LIVE_HTTP_WITH_CONTROLLED_SYNTHETIC_STATE' });
let stage = 'ready';
async function change(select, args, mutate, restore, operation) {
  const row = (await h.sql(select, args)).rows[0]; assert.ok(row);
  const undo = async () => { assert.equal((await restore(row)).rowCount, 1); assert.deepEqual((await h.sql(select, args)).rows, [row]); };
  assert.equal((await mutate(row)).rowCount, 1); cleanup.push(undo);
  await operation(); await undo(); cleanup.pop();
}
try {
  await h.anonymous('security_ready', '/ready', 200); await h.login(0);
  stage = 'membership';
  await change('SELECT id,status,disabled_at FROM client_workspace_membership WHERE member_id=$1 AND workspace_id=$2', [h.actor(0).id, a.workspaceId],
    row => { assert.equal(row.status, 'active'); assert.equal(row.disabled_at, null); return h.sql("UPDATE client_workspace_membership SET status='disabled',disabled_at=$1 WHERE id=$2 AND status='active' AND disabled_at IS NULL", [mark, row.id]); },
    row => h.sql("UPDATE client_workspace_membership SET status=$1,disabled_at=$2 WHERE id=$3 AND status='disabled' AND disabled_at=$4", [row.status, row.disabled_at, row.id, mark]),
    () => h.client(0, 'inactive_member_source', base + '/' + item.item.id + '/source' + qs, 403));
  pass('inactive-membership-every-request-source-denial');
  stage = 'operation-revocation';
  const role = h.fixture.roles.find(r => r.workspaceId === a.workspaceId && r.code === 'ai-itrade-admin'); assert.ok(role);
  await change('SELECT g.id,g.deleted_at FROM client_workspace_role_permission g JOIN client_workspace_permission p ON p.id=g.permission_id WHERE g.role_id=$1 AND p.code=$2',
    [role.id, 'plugin.ai-itrade.enterprise.operate'],
    row => { assert.equal(row.deleted_at, null); return h.sql('UPDATE client_workspace_role_permission SET deleted_at=$1 WHERE id=$2 AND deleted_at IS NULL', [mark, row.id]); },
    row => h.sql('UPDATE client_workspace_role_permission SET deleted_at=$1 WHERE id=$2 AND deleted_at=$3', [row.deleted_at, row.id, mark]),
    async () => { await h.client(0, 'read_without_operate', base + '/' + item.item.id + '/source' + qs, 200);
      await h.client(0, 'create_without_operate', base, 403, { method: 'POST', body: { ...item.input, idempotencyKey: 'b17_revoked_' + randomUUID().replaceAll('-', '') } }); });
  pass('view-does-not-imply-create-operation-and-revocation-before-idempotent-import');
  stage = 'account-status';
  await change('SELECT id,status,updated_at FROM member_user WHERE id=$1', [h.actor(0).id],
    row => { assert.equal(row.status, 'active'); return h.sql("UPDATE member_user SET status='disabled',updated_at=$1 WHERE id=$2 AND status='active' AND updated_at=$3", [mark, row.id, row.updated_at]); },
    row => h.sql("UPDATE member_user SET status=$1,updated_at=$2 WHERE id=$3 AND status='disabled' AND updated_at=$4", [row.status, row.updated_at, row.id, mark]),
    () => h.client(0, 'disabled_account', base + qs, 401));
  pass('disabled-account-original-session-denial');
  stage = 'admin-grant-revalidation';
  await change('SELECT id,status,deleted_at FROM admin_workspace_grant WHERE sys_user_id=$1 AND project_id=$2 AND workspace_id=$3 AND namespace=$4',
    [admin.fixture.admins.nativeTarget.id, h.projectId, a.workspaceId, 'ai-itrade:test'],
    row => { assert.equal(row.status, 'active'); assert.equal(row.deleted_at, null); return h.sql("UPDATE admin_workspace_grant SET status='suspended',deleted_at=$1 WHERE id=$2 AND status='active' AND deleted_at IS NULL", [mark, row.id]); },
    row => h.sql("UPDATE admin_workspace_grant SET status=$1,deleted_at=$2 WHERE id=$3 AND status='suspended' AND deleted_at=$4", [row.status, row.deleted_at, row.id, mark]),
    async () => { const r = await admin.http({ actor: 'admins.nativeTarget', name: 'revoked_enterprise_grant', path: '/admin/plugins/ai-itrade/campaign-leads/campaigns' + qs }); assert.equal(r.status, 404); assert.equal(r.envelope.data, null); });
  pass('admin-feature-permission-does-not-replace-current-explicit-enterprise-grant');
  stage = 'admin-audit-failure';
  const fn = 'b17_admin_' + randomUUID().replaceAll('-', ''), cid = admin.correlationId('admin_audit_failure');
  await h.sql(`CREATE FUNCTION public.${fn}() RETURNS trigger LANGUAGE plpgsql AS $b17$ BEGIN IF NEW.module='ai-itrade-admin' AND NEW.request_summary->>'correlationId'='${cid}' AND NEW.status='success' THEN RAISE EXCEPTION 'B17 synthetic audit failure'; END IF; RETURN NEW; END; $b17$`);
  await h.sql(`CREATE TRIGGER ${fn} BEFORE INSERT ON public.audit_log FOR EACH ROW EXECUTE FUNCTION public.${fn}()`);
  const undo = async () => { await h.sql(`DROP TRIGGER IF EXISTS ${fn} ON public.audit_log`); await h.sql(`DROP FUNCTION IF EXISTS public.${fn}()`); }; cleanup.push(undo);
  const failed = await admin.http({ actor: 'admins.nativeTarget', name: 'admin_audit_failure', path: '/admin/plugins/ai-itrade/campaign-leads/campaigns' + qs });
  assert.equal(failed.status, 503); assert.equal(failed.envelope.data, null); await undo(); cleanup.pop(); pass('admin-audit-failure-discloses-no-business-projection');
  stage = 'late-file-invalidation';
  const body = new FormData(); body.append('file', new Blob([readFileSync(resolve(h.root, '.artifacts/itrade-test/B17-pdf-samples/contract.pdf'))], { type: 'application/pdf' }), 'b17-late-source.pdf');
  const file = (await h.client(0, 'late_file_upload', '/client/files', 201, { method: 'POST', body })).data;
  const lateFn = 'b17_late_' + randomUUID().replaceAll('-', ''), hash = createHash('sha256').update(h.invocation + '_late_preview').digest('hex');
  await h.sql(`CREATE FUNCTION public.${lateFn}() RETURNS trigger LANGUAGE plpgsql AS $b17$ BEGIN IF NEW.module='files' AND NEW.action='download' AND NEW.status='success' AND NEW.request_summary->>'correlationIdHash'='${hash}' THEN UPDATE file_asset SET status='missing' WHERE id='${file.id}' AND status='active'; END IF; RETURN NEW; END; $b17$`);
  await h.sql(`CREATE TRIGGER ${lateFn} BEFORE INSERT ON public.audit_log FOR EACH ROW EXECUTE FUNCTION public.${lateFn}()`);
  const undoLate = async () => { await h.sql(`DROP TRIGGER IF EXISTS ${lateFn} ON public.audit_log`); await h.sql(`DROP FUNCTION IF EXISTS public.${lateFn}()`);
    // Only this newly uploaded fixture's deliberate test fault; no historical file is restored.
    await h.sql("UPDATE file_asset SET status='active' WHERE id=$1 AND status='missing' AND owner_id=$2", [file.id, h.actor(0).id]); };
  cleanup.push(undoLate);
  await h.client(0, 'late_preview', base + '/preview', 403, { method: 'POST', body: { enterpriseId: a.id, fileAssetId: file.id, documentType: 'contract' } });
  await undoLate(); cleanup.pop();
  assert.equal((await h.sql('SELECT id FROM ai_itrade_trade_pdf_import WHERE file_asset_id=$1', [file.id])).rowCount, 0);
  await h.client(0, 'delete_own_fault_fixture', '/client/files/' + file.id, 200, { method: 'DELETE' });
  pass('file-invalidated-after-first-read-refused-before-preview-text-disclosure');
  const result = { status: 'PASS', checks, requests: [...h.requests, ...admin.calls], temporaryStatesExactlyRestored: true, temporaryTriggersRemoved: true,
    note: 'Controlled test states exercise revalidation; prior B16 original-owner revocation remains separate evidence. No historical revocation restored.', newModelRequests: 0 };
  writeFileSync(resolve(h.root, '.artifacts/itrade-test/B17-security-http.json'), JSON.stringify(result, null, 2));
  console.log(JSON.stringify({ status: 'PASS', checks: checks.length, requests: result.requests.length, newModelRequests: 0 }));
} catch (error) { console.error(JSON.stringify({ status: 'FAIL', stage, reason: error.message })); writeFileSync(resolve(h.root, '.artifacts/itrade-test/B17-security-http-failure.json'), JSON.stringify({ status: 'FAIL', stage, reason: error.message, checks, requests: [...h.requests, ...admin.calls] }, null, 2)); process.exitCode = 1;
} finally { while (cleanup.length) await cleanup.pop()(); }
