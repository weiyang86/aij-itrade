// Coordinator-only exact synthetic scope preparation. No existing status/grant is repaired.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import policy from '../workspace-admin-policy.cjs';
import { withTestDatabase } from './test-database.mjs';
import { validateTestValues } from './test-config.mjs';
import { readSyntheticCredentials } from './test-seed.mjs';
import { enterpriseAccountsPath } from './enterprise-fixtures/main.mjs';
import { buildFixture, stableId } from './enterprise-fixtures/fixtures.mjs';
export const ledgerDefinitions = ['marketing', 'trade'].map(kind => ({ code: `plugin.ai-itrade.${kind}-ledger.view`,
  name: kind === 'marketing' ? 'AI-iTrade 营销任务台账查看' : 'AI-iTrade 企业贸易文档台账查看',
  action: 'view', path: '/api/plugins/ai-itrade/admin/ledger/' + kind, module: kind + '-ledger' }));
export async function adminLedgerResources(action = 'plan') {
  assert.ok(['plan', 'apply', 'menus-plan', 'menus-apply'].includes(action));
  const apply = action === 'apply' || action === 'menus-apply', menus = action.startsWith('menus-');
  return withTestDatabase(async (db, identity, values, owner) => {
    const base = readSyntheticCredentials(), extra = JSON.parse(readFileSync(enterpriseAccountsPath, 'utf8'));
    assert.equal(base.instanceId, owner.instanceId); assert.equal(extra.instanceId, owner.instanceId);
    const fixture = buildFixture(base, extra), namespace = validateTestValues(values).namespace, changes = [];
    await db.query('BEGIN');
    try {
      if (!apply) await db.query('SET TRANSACTION READ ONLY');
      else await db.query("SELECT pg_advisory_xact_lock(hashtext('aij-admin-users-write'))");
      const projects = (await db.query("SELECT id FROM project_profile WHERE id=$1 AND code='ai-itrade-test' AND environment='test' AND status='active' AND deleted_at IS NULL", [base.projectId])).rows;
      assert.equal(projects.length, 1);
      for (const account of base.admins) {
        const row = (await db.query('SELECT u.id,u.username,u.status,u.deleted_at,r.id AS role_id,r.status AS role_status,r.deleted_at AS role_deleted FROM sys_user u JOIN sys_user_role g ON g.user_id=u.id JOIN sys_role r ON r.id=g.role_id WHERE u.id=$1 AND r.id=$2', [account.id, account.roleId])).rows;
        assert.equal(row.length, 1); assert.equal(row[0].username, account.username); assert.equal(row[0].status, 'active');
        assert.equal(row[0].deleted_at, null); assert.equal(row[0].role_status, 'active'); assert.equal(row[0].role_deleted, null);
      }
      for (const enterprise of fixture.enterprises) {
        const rows = (await db.query("SELECT e.id FROM ai_itrade_enterprise e JOIN client_workspace w ON w.id=e.workspace_id WHERE e.id=$1 AND e.project_id=$2 AND e.workspace_id=$3 AND e.synthetic=true AND e.status='active' AND w.kind='organization' AND w.personal_owner_member_id IS NULL AND w.status='active' AND w.deleted_at IS NULL", [enterprise.id, base.projectId, enterprise.workspaceId])).rows;
        assert.equal(rows.length, 1);
      }
      if (!menus) {
        const core = policy.WORKSPACE_ADMIN_DEFINITIONS.find(x => x.code === policy.WORKSPACE_ADMIN_READ);
        for (const def of [{ ...core, module: 'core' }, ...ledgerDefinitions]) {
          let row = (await db.query('SELECT * FROM sys_permission WHERE permission_code=$1', [def.code])).rows[0];
          if (row) {
            for (const [column, expected] of Object.entries({ permission_name: def.name, resource_type: 'api', module: def.module, action: def.action, api_path: def.path, status: 'active' })) assert.equal(row[column], expected, 'Existing permission conflict');
          } else {
            const id = stableId(base.instanceId, 'b7-admin-permission-' + def.code); row = { id };
            changes.push({ type: 'permission', code: def.code });
            if (apply) await db.query("INSERT INTO sys_permission(id,permission_code,permission_name,resource_type,module,action,api_path,status,created_at,updated_at) VALUES($1,$2,$3,'api',$4,$5,$6,'active',now(),now())", [id, def.code, def.name, def.module, def.action, def.path]);
          }
          const existing = (await db.query('SELECT * FROM sys_role_permission WHERE role_id=$1 AND permission_id=$2', [base.admins[1].roleId, row.id])).rows;
          assert.ok(existing.length <= 1);
          if (!existing.length) {
            changes.push({ type: 'synthetic-role-permission', actor: base.admins[1].id, code: def.code });
            if (apply) await db.query('INSERT INTO sys_role_permission(id,role_id,permission_id) VALUES($1,$2,$3)', [stableId(base.instanceId, 'b7-admin-role-' + row.id), base.admins[1].roleId, row.id]);
          }
        }
        for (const [index, enterprise] of fixture.enterprises.entries()) {
          const actor = base.admins[index], id = stableId(base.instanceId, 'b7-admin-scope-' + index);
          const rows = (await db.query('SELECT * FROM admin_workspace_grant WHERE namespace=$1 AND project_id=$2 AND sys_user_id=$3 AND workspace_id=$4', [namespace, base.projectId, actor.id, enterprise.workspaceId])).rows;
          assert.ok(rows.length <= 1);
          if (rows.length) {
            assert.equal(rows[0].id, id); assert.equal(rows[0].mode, 'read'); assert.equal(rows[0].status, 'active'); assert.equal(rows[0].deleted_at, null, 'Never restore a revoked grant');
          } else {
            changes.push({ type: 'explicit-synthetic-workspace-read', actor: actor.id, enterpriseId: enterprise.id });
            if (apply) await db.query("INSERT INTO admin_workspace_grant(id,namespace,project_id,sys_user_id,workspace_id,mode,status,updated_at) VALUES($1,$2,$3,$4,$5,'read','active',now())", [id, namespace, base.projectId, actor.id, enterprise.workspaceId]);
          }
        }
      } else {
        // Only after real API/page acceptance, the coordinator exposes these exact permission-bound leaves.
        for (const [index, def] of ledgerDefinitions.entries()) {
          const id = stableId(base.instanceId, 'b7-admin-ledger-menu-' + index), path = '/admin/plugins/ai-itrade/records/' + ['marketing', 'trade'][index];
          assert.equal((await db.query("SELECT count(*)::int AS n FROM sys_permission WHERE permission_code=$1 AND status='active'", [def.code])).rows[0].n, 1);
          const rows = (await db.query('SELECT * FROM sys_menu WHERE path=$1 OR id=$2', [path, id])).rows;
          assert.ok(rows.length <= 1);
          if (rows.length) {
            const row = rows[0]; assert.equal(row.id, id); assert.equal(row.path, path); assert.equal(row.permission_code, def.code);
            assert.equal(row.plugin_code, 'ai-itrade'); assert.equal(row.status, 'active'); assert.equal(row.deleted_at, null); assert.equal(row.parent_id, null);
          } else {
            changes.push({ type: 'authorized-menu', path });
            if (apply) await db.query("INSERT INTO sys_menu(id,title,path,type,permission_code,plugin_code,sort_order,visible,status,created_at,updated_at) VALUES($1,$2,$3,'menu',$4,'ai-itrade',$5,true,'active',now(),now())", [id, def.name, path, def.code, 81 + index]);
          }
          const grants = (await db.query('SELECT id FROM sys_role_menu WHERE role_id=$1 AND menu_id=$2', [base.admins[1].roleId, id])).rows;
          if (!grants.length) { changes.push({ type: 'synthetic-menu-grant', path }); if (apply) await db.query('INSERT INTO sys_role_menu(id,role_id,menu_id) VALUES($1,$2,$3)', [stableId(base.instanceId, 'b7-menu-role-' + index), base.admins[1].roleId, id]); }
        }
      }
      await db.query(apply ? 'COMMIT' : 'ROLLBACK');
      return { status: apply ? 'APPLIED' : 'PLAN', identity, changes, existingRowsChanged: 0, ordinaryRolesGranted: 0, statusesRestored: false };
    } catch (error) { await db.query('ROLLBACK'); throw error; }
  });
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try { assert.equal(process.argv.length, 3); console.log(JSON.stringify(await adminLedgerResources(process.argv[2]))); }
  catch { console.error(JSON.stringify({ status: 'REJECTED', reason: 'Admin ledger metadata conflict or unsafe target' })); process.exitCode = 1; }
}
