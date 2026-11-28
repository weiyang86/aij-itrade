// Coordinator-only minimal synthetic grants. No account/status/old-grant replacement.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { withTestDatabase } from './test-database.mjs';
import { readSyntheticCredentials } from './test-seed.mjs';
import { enterpriseAccountsPath } from './enterprise-fixtures/main.mjs';
import { buildFixture, stableId } from './enterprise-fixtures/fixtures.mjs';

const definitions = [
  { code: 'plugin.ai-itrade.enterprise.operate', name: 'AI-iTrade enterprise business operate' },
  { code: 'plugin.ai-itrade.enterprise.export', name: 'AI-iTrade enterprise business export' },
];
export async function businessResources(action = 'plan') {
  assert.ok(['plan', 'apply'].includes(action));
  return withTestDatabase(async (db, identity, _values, owner) => {
    const base = readSyntheticCredentials();
    assert.equal(base.instanceId, owner.instanceId);
    const extra = JSON.parse(readFileSync(enterpriseAccountsPath, 'utf8'));
    assert.equal(extra.instanceId, owner.instanceId);
    const fixture = buildFixture(base, extra);
    await db.query('BEGIN');
    try {
      await db.query("SELECT pg_advisory_xact_lock(hashtext('ai-itrade-b6-synthetic-grants'))");
      const changes = [];
      const { rows: projects } = await db.query("SELECT id FROM project_profile WHERE id=$1 AND code='ai-itrade-test' AND environment='test' AND status='active' AND deleted_at IS NULL", [base.projectId]);
      assert.equal(projects.length, 1);
      for (const expected of fixture.roles) {
        const { rows: roles } = await db.query('SELECT id,workspace_id,code,is_system,status,deleted_at FROM client_workspace_role WHERE id=$1', [expected.id]);
        assert.equal(roles.length, 1);
        const role = roles[0];
        assert.equal(role.workspace_id, expected.workspaceId); assert.equal(role.code, expected.code);
        assert.equal(role.is_system, true); assert.equal(role.status, 'active'); assert.equal(role.deleted_at, null);
      }
      for (const definition of definitions) {
        const id = stableId(base.instanceId, 'b6-permission-' + definition.code);
        const { rows: permissions } = await db.query('SELECT id,code,name,status,deleted_at FROM client_workspace_permission WHERE code=$1 OR id=$2', [definition.code, id]);
        assert.ok(permissions.length <= 1, 'Permission conflict');
        if (permissions.length) {
          const p = permissions[0];
          assert.equal(p.id, id); assert.equal(p.code, definition.code); assert.equal(p.name, definition.name);
          assert.equal(p.status, 'active'); assert.equal(p.deleted_at, null, 'Never restore revoked permission');
        } else {
          changes.push({ type: 'permission', code: definition.code });
          if (action === 'apply') await db.query("INSERT INTO client_workspace_permission(id,code,name,status,created_at,updated_at) VALUES($1,$2,$3,'active',now(),now())", [id, definition.code, definition.name]);
        }
        // Only these six pre-existing pure-synthetic roles. User gets operate on own/assigned,
        // never export or all generic workspace permissions. API gate still checks every record.
        for (const role of fixture.roles.filter(r => definition.code.endsWith('.operate') || r.code !== 'ai-itrade-user')) {
          const grantId = stableId(base.instanceId, 'b6-grant-' + role.id + '-' + definition.code);
          const { rows: grants } = await db.query('SELECT id,role_id,permission_id,deleted_at FROM client_workspace_role_permission WHERE (role_id=$1 AND permission_id=$2) OR id=$3', [role.id, id, grantId]);
          assert.ok(grants.length <= 1, 'Grant conflict');
          if (grants.length) {
            assert.equal(grants[0].id, grantId); assert.equal(grants[0].role_id, role.id); assert.equal(grants[0].permission_id, id);
            assert.equal(grants[0].deleted_at, null, 'Never restore revoked grant');
          } else {
            changes.push({ type: 'grant', role: role.code, workspaceId: role.workspaceId, permission: definition.code });
            if (action === 'apply') await db.query('INSERT INTO client_workspace_role_permission(id,role_id,permission_id,created_at,updated_at) VALUES($1,$2,$3,now(),now())', [grantId, role.id, id]);
          }
        }
      }
      await db.query(action === 'apply' ? 'COMMIT' : 'ROLLBACK');
      return { status: action === 'apply' ? 'SYNTHETIC_BUSINESS_RESOURCES_APPLIED' : 'SYNTHETIC_BUSINESS_RESOURCES_PLAN', identity, changes,
        existingGrantsChanged: false, statusesRestored: false, passwordsChanged: false };
    } catch (error) { await db.query('ROLLBACK'); throw error; }
  });
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    assert.equal(process.argv.length, 3);
    console.log(JSON.stringify(await businessResources(process.argv[2])));
  } catch (error) { console.error(JSON.stringify({ status: 'REJECTED', reason: error.code ?? error.message?.split('\n')[0] })); process.exitCode = 1; }
}
