// Coordinator-only additions to original RBAC; never replace roles, restore grants or grant global review.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { withTestDatabase } from './test-database.mjs';
import { readSyntheticCredentials } from './test-seed.mjs';
import { enterpriseAccountsPath } from './enterprise-fixtures/main.mjs';
import { buildFixture, stableId } from './enterprise-fixtures/fixtures.mjs';

export async function b11Resources(action = 'plan') {
  assert.ok(['plan', 'apply'].includes(action));
  return withTestDatabase(async (db, identity, _values, owner) => {
    const base = readSyntheticCredentials(), extra = JSON.parse(readFileSync(enterpriseAccountsPath, 'utf8'));
    assert.equal(base.instanceId, owner.instanceId); assert.equal(extra.instanceId, owner.instanceId);
    const fixture = buildFixture(base, extra), enterprise = fixture.enterprises[0];
    const reviewer = fixture.members[0], adminRole = fixture.roles[0];
    const specs = [
      { code: 'plugin.ai-itrade.campaign.review', name: 'AI-iTrade enterprise campaign review', roles: [adminRole] },
      { code: 'workspace.knowledge.manage', name: 'Workspace knowledge manage', roles: [fixture.roles[0], fixture.roles[1], fixture.roles[4]] },
      { code: 'workspace.knowledge.query', name: 'Workspace knowledge query', roles: [fixture.roles[0], fixture.roles[1], fixture.roles[2], fixture.roles[4], fixture.roles[5]] },
    ];
    await db.query('BEGIN');
    try {
      await db.query("SELECT pg_advisory_xact_lock(hashtext('ai-itrade-b11-synthetic-grants'))");
      const { rows: projects } = await db.query("SELECT id FROM project_profile WHERE id=$1 AND code='ai-itrade-test' AND environment='test' AND status='active' AND deleted_at IS NULL FOR SHARE", [base.projectId]);
      assert.equal(projects.length, 1);
      for (const e of fixture.enterprises) {
        const { rows } = await db.query("SELECT id FROM ai_itrade_enterprise WHERE id=$1 AND project_id=$2 AND workspace_id=$3 AND synthetic=true AND status='active' FOR SHARE", [e.id, base.projectId, e.workspaceId]);
        assert.equal(rows.length, 1, 'Expected exact existing synthetic enterprise mapping');
      }
      // The review role must resolve to THIS single synthetic identity, never a broad administrator group.
      const { rows: reviewers } = await db.query("SELECT member_id FROM client_workspace_membership WHERE role_id=$1 AND workspace_id=$2 AND status='active' AND disabled_at IS NULL AND removed_at IS NULL AND deleted_at IS NULL ORDER BY member_id FOR SHARE", [adminRole.id, enterprise.workspaceId]);
      assert.deepEqual(reviewers.map(r => r.member_id), [reviewer.id], 'Refuse implicit review access for additional identities');
      const changes = [];
      for (const spec of specs) {
        const intendedId = stableId(base.instanceId, 'b11-permission-' + spec.code);
        const { rows: permissions } = await db.query('SELECT id,code,status,deleted_at FROM client_workspace_permission WHERE code=$1 OR id=$2 FOR SHARE', [spec.code, intendedId]);
        assert.ok(permissions.length <= 1, 'Permission collision');
        let permissionId = intendedId;
        if (permissions.length) {
          const p = permissions[0]; assert.equal(p.code, spec.code); assert.equal(p.status, 'active'); assert.equal(p.deleted_at, null, 'Do not restore permission');
          permissionId = p.id;
        } else {
          changes.push({ type: 'permission', code: spec.code });
          if (action === 'apply') await db.query("INSERT INTO client_workspace_permission(id,code,name,status,created_at,updated_at) VALUES($1,$2,$3,'active',now(),now())", [permissionId, spec.code, spec.name]);
        }
        for (const expected of spec.roles) {
          const { rows: roles } = await db.query("SELECT id,workspace_id,code,is_system,status,deleted_at FROM client_workspace_role WHERE id=$1 FOR SHARE", [expected.id]);
          assert.equal(roles.length, 1); const role = roles[0];
          assert.equal(role.workspace_id, expected.workspaceId); assert.equal(role.code, expected.code);
          assert.equal(role.is_system, true); assert.equal(role.status, 'active'); assert.equal(role.deleted_at, null);
          const grantId = stableId(base.instanceId, 'b11-grant-' + role.id + '-' + spec.code);
          const { rows: grants } = await db.query('SELECT id,role_id,permission_id,deleted_at FROM client_workspace_role_permission WHERE (role_id=$1 AND permission_id=$2) OR id=$3 FOR SHARE', [role.id, permissionId, grantId]);
          assert.ok(grants.length <= 1, 'Grant collision');
          if (grants.length) {
            assert.equal(grants[0].role_id, role.id); assert.equal(grants[0].permission_id, permissionId);
            assert.equal(grants[0].deleted_at, null, 'Never restore a revoked grant');
          } else {
            changes.push({ type: 'grant', roleId: role.id, workspaceId: role.workspace_id, code: spec.code });
            if (action === 'apply') await db.query('INSERT INTO client_workspace_role_permission(id,role_id,permission_id,created_at,updated_at) VALUES($1,$2,$3,now(),now())', [grantId, role.id, permissionId]);
          }
        }
      }
      if (action === 'apply' && changes.length) {
        await db.query("INSERT INTO audit_log(id,module,action,status,method,path,resource_type,resource_id,request_summary,created_at) VALUES($1,'ai-itrade-business','test.resources.register','success','POST','local/ai-itrade/test/b11-resources','synthetic-rbac-resources',$2,$3::jsonb,now())",
          [randomUUID(), enterprise.id, JSON.stringify({ correlationId: 'b11-resources-' + randomUUID(), runId: 'run_ea85fb033593', taskId: 'task_36bc2af87095', changes, explicitReviewerMemberId: reviewer.id })]);
      }
      await db.query(action === 'apply' ? 'COMMIT' : 'ROLLBACK');
      return { status: action === 'apply' ? 'APPLIED' : 'PLAN', identity, changes, reviewEnterpriseId: enterprise.id,
        explicitReviewerMemberId: reviewer.id, additionalReviewIdentities: 0, existingRowsReplaced: false, revokedRowsRestored: false };
    } catch (error) { await db.query('ROLLBACK'); throw error; }
  });
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try { assert.equal(process.argv.length, 3); console.log(JSON.stringify(await b11Resources(process.argv[2]))); }
  catch (error) { console.error(JSON.stringify({ status: 'REJECTED', reason: error.code ?? error.message?.split('\n')[0] })); process.exitCode = 1; }
}
