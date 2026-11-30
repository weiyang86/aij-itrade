// Root only: project-target protected, minimal original RBAC/menu metadata. Never repairs revoked rows.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { withTestDatabase } from './test-database.mjs';
import { readSyntheticCredentials } from './test-seed.mjs';
import { enterpriseAccountsPath } from './enterprise-fixtures/main.mjs';
import { buildFixture, stableId } from './enterprise-fixtures/fixtures.mjs';
import runtimePolicy from '../runtime-policy.cjs';

export async function b13Resources(action = 'plan') {
  assert.ok(['plan', 'apply'].includes(action));
  return withTestDatabase(async (db, identity, _values, owner) => {
    const base = readSyntheticCredentials(), extra = JSON.parse(readFileSync(enterpriseAccountsPath, 'utf8'));
    assert.equal(base.instanceId, owner.instanceId); assert.equal(extra.instanceId, owner.instanceId);
    const f = buildFixture(base, extra), e = f.enterprises[0], changes = [];
    await db.query('BEGIN');
    try {
      await db.query("SELECT pg_advisory_xact_lock(hashtext('aij-admin-users-write'))");
      assert.equal((await db.query("SELECT id FROM project_profile WHERE id=$1 AND code='ai-itrade-test' AND environment='test' AND status='active' AND deleted_at IS NULL FOR SHARE", [base.projectId])).rowCount, 1);
      assert.equal((await db.query("SELECT id FROM ai_itrade_enterprise WHERE id=$1 AND project_id=$2 AND workspace_id=$3 AND synthetic=true AND status='active' FOR SHARE", [e.id, base.projectId, e.workspaceId])).rowCount, 1);
      for (const [index, code] of [[0, 'plugin.ai-itrade.knowledge-sharing.publish'], [1, 'plugin.ai-itrade.knowledge-sharing.review'], [2, 'workspace.knowledge.query']]) {
        const role = f.roles[index], member = f.members[index];
        const members = await db.query(`SELECT m.member_id FROM client_workspace_membership m JOIN member_user u ON u.id=m.member_id
          JOIN ai_itrade_member_home h ON h.project_id=$3 AND h.member_id=u.id AND h.home_enterprise_id=$4
          WHERE m.role_id=$1 AND m.workspace_id=$2 AND m.deleted_at IS NULL AND m.status='active' AND m.disabled_at IS NULL AND m.removed_at IS NULL
            AND u.deleted_at IS NULL AND u.status='active' AND u.email_verified_at IS NOT NULL ORDER BY m.member_id FOR SHARE OF m,u,h`, [role.id, e.workspaceId, base.projectId, e.id]);
        assert.deepEqual(members.rows.map(r => r.member_id), [member.id]);
        const all = await db.query('SELECT member_id FROM client_workspace_membership WHERE role_id=$1 AND workspace_id=$2 AND deleted_at IS NULL ORDER BY member_id FOR SHARE', [role.id, e.workspaceId]);
        assert.deepEqual(all.rows.map(r => r.member_id), [member.id], 'One explicitly designated synthetic identity only');
        const permissionId = stableId(base.instanceId, 'b13-client-permission-' + code), grantId = stableId(base.instanceId, 'b13-client-grant-' + role.id + '-' + code);
        const ps = (await db.query('SELECT id,code,status,deleted_at FROM client_workspace_permission WHERE code=$1 OR id=$2 FOR SHARE', [code, permissionId])).rows;
        assert.ok(ps.length <= 1); let canonicalId = permissionId;
        if (ps.length) { assert.equal(ps[0].code, code); assert.equal(ps[0].status, 'active'); assert.equal(ps[0].deleted_at, null); canonicalId = ps[0].id; }
        else { changes.push({ type: 'client-permission', code }); if (action === 'apply') await db.query("INSERT INTO client_workspace_permission(id,code,name,status,created_at,updated_at) VALUES($1,$2,$2,'active',now(),now())", [permissionId, code]); }
        const gs = (await db.query('SELECT id,role_id,permission_id,deleted_at FROM client_workspace_role_permission WHERE (role_id=$1 AND permission_id=$2) OR id=$3 FOR SHARE', [role.id, canonicalId, grantId])).rows;
        assert.ok(gs.length <= 1);
        if (gs.length) { assert.equal(gs[0].role_id, role.id); assert.equal(gs[0].permission_id, canonicalId); assert.equal(gs[0].deleted_at, null); }
        else { changes.push({ type: 'client-grant', code, memberId: member.id, enterpriseId: e.id }); if (action === 'apply') await db.query('INSERT INTO client_workspace_role_permission(id,role_id,permission_id,created_at,updated_at) VALUES($1,$2,$3,now(),now())', [grantId, role.id, canonicalId]); }
      }
      // Original SysUser permissions are separate from ClientMember. No global business enterprise grant is created.
      const runtime = runtimePolicy.RUNTIME_DEFINITIONS.find(d => d.code === runtimePolicy.RUNTIME_READ_PERMISSION);
      const runtimeId = stableId(base.instanceId, 'b13-runtime-read');
      const runtimeRows = (await db.query('SELECT id,permission_code,status FROM sys_permission WHERE permission_code=$1 OR id=$2 FOR SHARE', [runtime.code, runtimeId])).rows;
      assert.ok(runtimeRows.length <= 1);
      if (runtimeRows.length) { assert.equal(runtimeRows[0].permission_code, runtime.code); assert.equal(runtimeRows[0].status, 'active'); }
      else { changes.push({ type: 'original-admin-permission', code: runtime.code }); if (action === 'apply') await db.query(`INSERT INTO sys_permission(id,permission_code,permission_name,resource_type,module,action,api_path,status,created_at,updated_at)
        VALUES($1,$2,$3,'api','core',$4,$5,'active',now(),now())`, [runtimeId, runtime.code, runtime.name, runtime.action, runtime.path]); }
      const code = 'plugin.ai-itrade.model-operations.export', permissionId = stableId(base.instanceId, 'b13-admin-' + code);
      const ps = (await db.query('SELECT id,permission_code,status,module,action FROM sys_permission WHERE permission_code=$1 OR id=$2 FOR SHARE', [code, permissionId])).rows;
      assert.ok(ps.length <= 1);
      if (ps.length) { assert.equal(ps[0].permission_code, code); assert.equal(ps[0].status, 'active'); assert.equal(ps[0].action, 'export');
        if (ps[0].module !== 'model-operations') {
          // Correct only this batch's newly created definition, never inherited grants or unrelated permissions.
          assert.equal(ps[0].id, permissionId); assert.equal(ps[0].module, 'ai-itrade');
          changes.push({ type: 'b13-definition-correction', code });
          if (action === 'apply') await db.query("UPDATE sys_permission SET module='model-operations',updated_at=now() WHERE id=$1 AND module='ai-itrade'", [permissionId]);
        }
      }
      else { changes.push({ type: 'admin-permission', code }); if (action === 'apply') await db.query(`INSERT INTO sys_permission(id,permission_code,permission_name,resource_type,module,action,api_path,status,created_at,updated_at)
        VALUES($1,$2,'AI-iTrade 脱敏运行元数据导出','api','model-operations','export','/api/plugins/ai-itrade/admin/model-operations/runs/:id/export','active',now(),now())`, [permissionId, code]); }
      const menuId = stableId(base.instanceId, 'b13-model-menu'), path = '/admin/plugins/ai-itrade/model-operations';
      const menus = (await db.query('SELECT id,path,permission_code,status,deleted_at,plugin_code FROM sys_menu WHERE path=$1 OR id=$2 FOR SHARE', [path, menuId])).rows;
      assert.ok(menus.length <= 1);
      if (menus.length) { assert.equal(menus[0].path, path); assert.equal(menus[0].permission_code, 'admin.runtime.read'); assert.equal(menus[0].status, 'active'); assert.equal(menus[0].deleted_at, null); assert.equal(menus[0].plugin_code, 'ai-itrade'); }
      else { changes.push({ type: 'menu', path }); if (action === 'apply') await db.query(`INSERT INTO sys_menu(id,title,path,type,permission_code,plugin_code,sort_order,visible,status,created_at,updated_at)
        VALUES($1,'模型运行与关联审计',$2,'menu','admin.runtime.read','ai-itrade',83,true,'active',now(),now())`, [menuId, path]); }
      if (action === 'apply' && changes.length) await db.query(`INSERT INTO audit_log(id,module,action,status,method,path,resource_type,resource_id,request_summary,created_at)
        VALUES($1,'ai-itrade-business','test.resources.register','success','POST','local/ai-itrade/test/b13-resources','synthetic-rbac-resources',$2,$3::jsonb,now())`,
      [randomUUID(), e.id, JSON.stringify({ correlationId: 'b13-resources-' + randomUUID(), runId: 'run_ea85fb033593', changes })]);
      await db.query(action === 'apply' ? 'COMMIT' : 'ROLLBACK');
      return { status: action === 'apply' ? 'APPLIED' : 'PLAN', identity, changes, existingRowsReplaced: false, revokedRowsRestored: false, sysUserRoleGrantsAdded: 0 };
    } catch (error) { await db.query('ROLLBACK'); throw error; }
  });
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try { assert.equal(process.argv.length, 3); console.log(JSON.stringify(await b13Resources(process.argv[2]))); }
  catch (error) { console.error(JSON.stringify({ status: 'REJECTED', reason: error.code ?? error.message?.split('\n')[0] })); process.exitCode = 1; }
}
