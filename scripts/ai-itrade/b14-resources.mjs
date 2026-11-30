// Root-only metadata registration in original RBAC. Existing revocations are never repaired.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { withTestDatabase } from './test-database.mjs';
import { readSyntheticCredentials } from './test-seed.mjs';
import { enterpriseAccountsPath } from './enterprise-fixtures/main.mjs';
import { buildFixture, stableId } from './enterprise-fixtures/fixtures.mjs';

export async function b14Resources(action = 'plan') {
  assert.ok(['plan', 'apply'].includes(action));
  return withTestDatabase(async (db, identity, _values, owner) => {
    const base = readSyntheticCredentials(), extra = JSON.parse(readFileSync(enterpriseAccountsPath, 'utf8'));
    assert.equal(base.instanceId, owner.instanceId); assert.equal(extra.instanceId, owner.instanceId);
    const f = buildFixture(base, extra), enterprise = f.enterprises[0], maintainer = f.members[0], role = f.roles[0];
    const code = 'plugin.ai-itrade.trade-document.assign', permissionId = stableId(base.instanceId, 'b14-permission-' + code);
    const grantId = stableId(base.instanceId, 'b14-grant-' + role.id + '-' + code), changes = [];
    await db.query('BEGIN');
    try {
      await db.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", ["aij-client-workspace-membership:" + enterprise.workspaceId]);
      assert.equal((await db.query("SELECT id FROM project_profile WHERE id=$1 AND code='ai-itrade-test' AND environment='test' AND status='active' AND deleted_at IS NULL FOR SHARE", [base.projectId])).rowCount, 1);
      assert.equal((await db.query("SELECT id FROM ai_itrade_enterprise WHERE id=$1 AND project_id=$2 AND workspace_id=$3 AND synthetic=true AND status='active' FOR SHARE", [enterprise.id, base.projectId, enterprise.workspaceId])).rowCount, 1);
      const { rows: roles } = await db.query("SELECT id FROM client_workspace_role WHERE id=$1 AND workspace_id=$2 AND code='ai-itrade-admin' AND is_system=true AND status='active' AND deleted_at IS NULL FOR SHARE", [role.id, enterprise.workspaceId]); assert.equal(roles.length, 1);
      const { rows: users } = await db.query(`SELECT m.member_id FROM client_workspace_membership m JOIN member_user u ON u.id=m.member_id
        JOIN ai_itrade_member_home h ON h.project_id=$3 AND h.member_id=u.id AND h.home_enterprise_id=$4
        WHERE m.role_id=$1 AND m.workspace_id=$2 AND m.status='active' AND m.disabled_at IS NULL AND m.removed_at IS NULL
          AND m.deleted_at IS NULL AND u.status='active' AND u.deleted_at IS NULL AND u.email_verified_at IS NOT NULL ORDER BY m.member_id FOR SHARE OF m,u,h`,
      [role.id, enterprise.workspaceId, base.projectId, enterprise.id]);
      assert.deepEqual(users.map(u => u.member_id), [maintainer.id], 'Only the explicit active synthetic maintainer');
      const { rows: allMembers } = await db.query('SELECT member_id FROM client_workspace_membership WHERE role_id=$1 AND workspace_id=$2 AND deleted_at IS NULL ORDER BY member_id FOR SHARE', [role.id, enterprise.workspaceId]);
      assert.deepEqual(allMembers.map(m => m.member_id), [maintainer.id], 'Do not grant an existing group of other identities');
      const { rows: ps } = await db.query('SELECT id,code,status,deleted_at FROM client_workspace_permission WHERE code=$1 OR id=$2 FOR SHARE', [code, permissionId]);
      assert.ok(ps.length <= 1); let canonicalPermissionId = permissionId;
      if (ps.length) {
        assert.equal(ps[0].code, code); assert.equal(ps[0].status, 'active'); assert.equal(ps[0].deleted_at, null, 'Do not restore permission'); canonicalPermissionId = ps[0].id;
      } else {
        changes.push({ type: 'permission', code });
        if (action === 'apply') await db.query("INSERT INTO client_workspace_permission(id,code,name,status,created_at,updated_at) VALUES($1,$2,'AI-iTrade trade document assignment','active',now(),now())", [permissionId, code]);
      }
      const { rows: gs } = await db.query('SELECT id,role_id,permission_id,deleted_at FROM client_workspace_role_permission WHERE (role_id=$1 AND permission_id=$2) OR id=$3 FOR SHARE', [role.id, canonicalPermissionId, grantId]);
      assert.ok(gs.length <= 1);
      if (gs.length) {
        assert.equal(gs[0].role_id, role.id); assert.equal(gs[0].permission_id, canonicalPermissionId); assert.equal(gs[0].deleted_at, null, 'Do not restore revoked grant');
      } else {
        changes.push({ type: 'grant', roleId: role.id, enterpriseId: enterprise.id, memberId: maintainer.id });
        if (action === 'apply') await db.query('INSERT INTO client_workspace_role_permission(id,role_id,permission_id,created_at,updated_at) VALUES($1,$2,$3,now(),now())', [grantId, role.id, canonicalPermissionId]);
      }
      if (action === 'apply' && changes.length) await db.query(`INSERT INTO audit_log(id,module,action,status,method,path,resource_type,resource_id,request_summary,created_at)
        VALUES($1,'ai-itrade-business','test.resources.register','success','POST','local/ai-itrade/test/b14-resources','synthetic-rbac-resources',$2,$3::jsonb,now())`,
      [randomUUID(), enterprise.id, JSON.stringify({ correlationId: 'b14-resources-' + randomUUID(), runId: 'run_ea85fb033593', taskId: 'task_96c6c9aea71e', changes, explicitMaintainerMemberId: maintainer.id })]);
      await db.query(action === 'apply' ? 'COMMIT' : 'ROLLBACK');
      return { status: action === 'apply' ? 'APPLIED' : 'PLAN', identity, changes, enterpriseId: enterprise.id, explicitMaintainerMemberId: maintainer.id,
        otherIdentitiesGranted: 0, existingRowsReplaced: false, revokedRowsRestored: false };
    } catch (e) { await db.query('ROLLBACK'); throw e; }
  });
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try { assert.equal(process.argv.length, 3); console.log(JSON.stringify(await b14Resources(process.argv[2]))); }
  catch (e) { console.error(JSON.stringify({ status: 'REJECTED', reason: e.code ?? e.message?.split('\n')[0] })); process.exitCode = 1; }
}
