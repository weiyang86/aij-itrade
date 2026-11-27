import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root } from '../../ai-itrade/test-config.mjs';
import { withTestDatabase } from '../../ai-itrade/test-database.mjs';
import { main } from '../../ai-itrade/core-management-resources/main.mjs';
import { createRunner } from '../../ai-itrade/core-management-resources/runner.mjs';
import { declaration } from '../../ai-itrade/core-management-resources/resources.mjs';

const require = createRequire(resolve(root, 'apps/api/package.json'));
const { PrismaClient } = require('@prisma/client');
const json = value => JSON.parse(JSON.stringify(value));
const results = [], baseline = JSON.parse(readFileSync(resolve(root, '.artifacts/itrade-test/B4-core-resources-before.json')));
const initialPlan = JSON.parse(readFileSync(resolve(root, '.artifacts/itrade-test/B4-core-resources-plan.json')));
const installed = await main('apply'), repeated = await main('apply');
assert.equal(repeated.created, 0);
// Retest the actual runner without resetting data. Only our own leaf changes inside an uncommitted PG transaction.
const leaf = declaration.menus.at(-1);
const snapshot = () => withTestDatabase(async db => json({
  counts: (await db.query('SELECT (SELECT count(*)::int FROM sys_permission) AS permissions,(SELECT count(*)::int FROM sys_menu) AS menus')).rows[0],
  leaf: (await db.query('SELECT * FROM sys_menu WHERE id=$1', [leaf.id])).rows[0]
}));
const original = await snapshot(); assert.ok(original.leaf && original.leaf.path === leaf.path && original.leaf.deleted_at === null);
function transactionScenario(prepare, finish) {
  return createRunner({
    withDatabase: operation => withTestDatabase((_db, identity, values) => operation(identity, values.TEST_DATABASE_URL)),
    createPrisma: url => {
      const prisma = new PrismaClient({ datasources: { db: { url } } });
      return {
        $transaction: (operation, settings) => prisma.$transaction(async tx => {
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('aij-admin-users-write'))`;
          await tx.$executeRaw`LOCK TABLE public.sys_permission, public.sys_menu IN SHARE ROW EXCLUSIVE MODE`;
          const current = await tx.sysMenu.findUniqueOrThrow({ where: { id: leaf.id } });
          assert.equal(current.path, leaf.path); assert.equal(current.pluginCode, null); assert.equal(current.deletedAt, null);
          assert.equal(await tx.sysRoleMenu.count({ where: { menuId: leaf.id } }), 0);
          await prepare(tx);
          const result = await operation(tx);
          return finish(tx, result);
        }, settings),
        $disconnect: () => prisma.$disconnect()
      };
    }
  })('apply');
}
let reachedInsert = false;
await assert.rejects(transactionScenario(
  tx => tx.sysMenu.delete({ where: { id: leaf.id } }),
  async (tx, result) => {
    assert.equal(result.created, 1); reachedInsert = true;
    assert.equal((await tx.sysMenu.findUniqueOrThrow({ where: { id: leaf.id } })).status, 'active');
    await tx.$queryRawUnsafe('SELECT 1/0');
    return result;
  }
), error => error.code === 'P2010' && error.meta?.code === '22012');
assert.equal(reachedInsert, true); assert.deepEqual(await snapshot(), original);
results.push({ id: 'actual-runner-insert-then-real-pg-division-error-rolls-back-owned-leaf', pass: true });
await assert.rejects(transactionScenario(
  tx => tx.sysMenu.update({ where: { id: leaf.id }, data: { status: 'disabled', deletedAt: new Date() } }),
  () => { throw new Error('A tombstone must never be accepted'); }
), error => error.code === 'MENU_CONFLICT');
assert.deepEqual(await snapshot(), original);
results.push({ id: 'actual-disabled-soft-deleted-owned-leaf-rejected-with-no-committed-change', pass: true });
const after = await withTestDatabase(async db => json({
  grants: (await db.query('SELECT * FROM sys_role_permission ORDER BY id')).rows,
  roleMenus: (await db.query('SELECT * FROM sys_role_menu ORDER BY id')).rows,
  plugin: (await db.query('SELECT * FROM sys_menu WHERE path=$1', ['/admin/plugins/ai-itrade'])).rows
}));
assert.deepEqual(after.grants, baseline.grants); assert.deepEqual(after.roleMenus, baseline.roleMenus); assert.deepEqual(after.plugin, baseline.plugin);
results.push({ id: 'guarded-initial-plan-and-current-repeat-zero', firstPlanChanges: initialPlan.plan.changes, currentCreated: installed.created, repeatCreated: repeated.created, pass: true });
results.push({ id: 'original-role-grants-and-plugin-menu-unchanged', pass: true });
writeFileSync(resolve(root, '.artifacts/itrade-test/B4-core-management-pg.json'), JSON.stringify({ status: 'PASS', at: new Date().toISOString(), results, checks: results.length, initialPlanChanges: initialPlan.plan.changes, repeated: repeated.created, realRollback: true, noAutomaticGrants: true }, null, 2) + '\n');
console.log(JSON.stringify({ status: 'PASS', checks: results.length, firstPlanChanges: initialPlan.plan.changes, repeatCreated: repeated.created, realRollback: true, originalGrantsAndPluginUnchanged: true }));
