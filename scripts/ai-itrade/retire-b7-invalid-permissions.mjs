// Narrow repair of this batch's two unshipped declarations rejected by the original manifest owner.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { withTestDatabase } from './test-database.mjs';
import { readSyntheticCredentials } from './test-seed.mjs';
import { stableId } from './enterprise-fixtures/fixtures.mjs';
assert.deepEqual(process.argv.slice(2), ['--execute']);
const base = readSyntheticCredentials();
const result = await withTestDatabase(async db => {
  await db.query('BEGIN'); const retired = [];
  try {
    await db.query("SELECT pg_advisory_xact_lock(hashtext('aij-admin-users-write'))");
    for (const kind of ['marketing', 'trade']) {
      const code = `plugin.ai-itrade.${kind}.ledger.view`, id = stableId(base.instanceId, 'b7-admin-permission-' + code);
      const rows = (await db.query('SELECT * FROM sys_permission WHERE permission_code=$1 FOR UPDATE', [code])).rows;
      if (!rows.length) continue;
      const row = rows[0]; assert.equal(row.id, id); assert.equal(row.module, 'ai-itrade'); assert.equal(row.action, 'view');
      assert.ok(['active', 'disabled'].includes(row.status));
      assert.equal((await db.query('SELECT count(*)::int AS n FROM sys_menu WHERE permission_code=$1', [code])).rows[0].n, 0);
      const grants = (await db.query('SELECT * FROM sys_role_permission WHERE permission_id=$1', [id])).rows;
      for (const grant of grants) { assert.equal(grant.role_id, base.admins[1].roleId); assert.equal(grant.id, stableId(base.instanceId, 'b7-admin-role-' + id)); }
      if (row.status === 'active') {
        await db.query('DELETE FROM sys_role_permission WHERE permission_id=$1 AND role_id=$2', [id, base.admins[1].roleId]);
        await db.query("UPDATE sys_permission SET status='disabled' WHERE id=$1", [id]);
        await db.query("INSERT INTO audit_log(id,module,action,status,resource_type,resource_id,request_summary,created_at) VALUES($1,'ai-itrade-admin','metadata.namespace-correction','success','permission',$2,$3::jsonb,now())", [randomUUID(), id, JSON.stringify({ correlationId: 'b7-namespace-' + randomUUID(), reason: 'original-manifest-module-action-grammar', retiredCode: code, replacementCode: `plugin.ai-itrade.${kind}-ledger.view` })]);
        retired.push(code);
      }
    }
    await db.query('COMMIT'); return { status: 'PASS', retired, existingUnrelatedRowsChanged: 0, oldPermissionRowsRetained: true };
  } catch (error) { await db.query('ROLLBACK'); throw error; }
});
console.log(JSON.stringify(result));
