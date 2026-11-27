import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root, loadTestState, validateTestValues } from '../../ai-itrade/test-config.mjs';
import { withTestDatabase } from '../../ai-itrade/test-database.mjs';
import { readSyntheticCredentials } from '../../ai-itrade/test-seed.mjs';

const { owner, values } = loadTestState(), runtime = validateTestValues(values);
await withTestDatabase(async () => {});
Object.assign(process.env, values, { NODE_ENV: 'test' });
const require = createRequire(import.meta.url);
require('ts-node').register({ project: 'apps/api/tsconfig.json', transpileOnly: true });
const { ConfigService } = require('@nestjs/config');
const { PrismaService } = require('../../../apps/api/src/prisma/prisma.service.ts');
const { PermissionsService } = require('../../../apps/api/src/rbac/permissions.service.ts');
const { ManagementAccessService } = require('../../../apps/api/src/rbac/management-access.service.ts');
const { PluginLifecycleService } = require('../../../apps/api/src/plugin-runtime/plugin-lifecycle.service.ts');
const { PluginCatalog } = require('../../../apps/api/src/plugin-runtime/plugin-catalog.ts');
const { iTradePluginRegistration: registration } = require('../../../apps/api/src/plugins/ai-itrade/ai-itrade-plugin.ts');
const { definePluginManifest } = require('../../../apps/api/src/plugin-runtime/plugin-manifest.ts');
const p1 = new PrismaService(new ConfigService(runtime)), p2 = new PrismaService(new ConfigService(runtime));
const service = (prisma, projectId = 'ai-itrade', plugin = registration) => new PluginLifecycleService(prisma,
  new ManagementAccessService(prisma, new PermissionsService(prisma)), new ConfigService({ ...runtime, projectId }), new PluginCatalog(new Map([['ai-itrade', plugin]])));
const main = service(p1), actor = readSyntheticCredentials().admins[0].id, results = [];
const menuKey = { path: '/admin/plugins/ai-itrade' }, permissionKey = { permissionCode: 'plugin.ai-itrade.project.view' };
let originalMenu, originalPermission;
const directory = resolve(root, '.artifacts/itrade-test'); mkdirSync(directory, { recursive: true });
try {
  assert.equal((await p1.readiness()).ready, true); assert.equal((await p2.readiness()).ready, true);
  await main.disable('ai-itrade', actor, 'itrade-pg-prepare');
  originalMenu = await p1.sysMenu.findUnique({ where: menuKey }); originalPermission = await p1.sysPermission.findUnique({ where: permissionKey });
  const originalRoles = await p1.sysRolePermission.count();
  for (const [name, delegate, where, patch] of [
    ['permission-collision', p1.sysPermission, permissionKey, { apiPath: '/api/occupied-test' }],
    ['permission-disabled', p1.sysPermission, permissionKey, { status: 'disabled' }],
    ['menu-foreign-owner', p1.sysMenu, menuKey, { pluginCode: 'foreign-test' }],
    ['menu-disabled', p1.sysMenu, menuKey, { status: 'disabled' }],
    ['menu-deleted', p1.sysMenu, menuKey, { deletedAt: new Date() }],
    ['menu-hidden', p1.sysMenu, menuKey, { visible: false }],
    ['menu-parent-collision', p1.sysMenu, menuKey, { parentId: randomUUID() }]
  ]) {
    const original = delegate === p1.sysPermission ? originalPermission : originalMenu;
    await delegate.update({ where, data: patch });
    const operations = await p1.pluginOperation.count();
    try {
      await assert.rejects(main.install('ai-itrade', '0.1.0', actor, 'itrade-pg-' + name), error => error.getStatus?.() === 409);
      assert.equal(await p1.pluginOperation.count(), operations); assert.equal(await p1.sysRolePermission.count(), originalRoles);
      const current = await delegate.findUnique({ where }); for (const key of Object.keys(patch)) assert.deepEqual(current[key], patch[key]);
      results.push({ id: name, pass: true });
    } finally { await delegate.update({ where, data: Object.fromEntries(Object.keys(patch).map(key => [key, original[key]])) }); }
  }
  const extraCode = 'plugin.ai-itrade.rollback.view';
  assert.equal(await p1.sysPermission.count({ where: { permissionCode: extraCode } }), 0);
  const extra = { ...registration, manifest: definePluginManifest({ ...registration.manifest, permissions: [[extraCode, 'Rollback probe', 'rollback', 'view', '/api/plugins/ai-itrade/rollback'], ...registration.manifest.permissions] }) };
  await p1.sysMenu.update({ where: menuKey, data: { pluginCode: 'foreign-test' } });
  try {
    await assert.rejects(service(p1, 'ai-itrade', extra).install('ai-itrade', '0.1.0', actor, 'itrade-pg-late-rollback'), error => error.getStatus?.() === 409);
    assert.equal(await p1.sysPermission.count({ where: { permissionCode: extraCode } }), 0);
    results.push({ id: 'real-transaction-late-collision-rolls-back-permission', pass: true });
  } finally { await p1.sysMenu.update({ where: menuKey, data: { pluginCode: originalMenu.pluginCode } }); }
  let second = await p1.projectProfile.findUnique({ where: { code: 'ai-itrade-secondary-test' } });
  if (!second) second = await p1.projectProfile.create({ data: { code: 'ai-itrade-secondary-test', name: 'Synthetic concurrency probe', organizationId: (await p1.projectProfile.findUnique({ where: { code: 'ai-itrade-test' } })).organizationId,
    environment: 'test', brand: { syntheticTestInstance: owner.instanceId } } });
  assert.equal(second.brand.syntheticTestInstance, owner.instanceId);
  await Promise.all([main.install('ai-itrade', '0.1.0', actor, 'itrade-pg-parallel-main'), service(p2, 'ai-itrade-secondary').install('ai-itrade', '0.1.0', actor, 'itrade-pg-parallel-secondary')]);
  assert.equal(await p1.sysMenu.count({ where: menuKey }), 1); assert.equal(await p1.sysPermission.count({ where: permissionKey }), 1);
  assert.equal(await p1.pluginInstallation.count({ where: { pluginCode: 'ai-itrade' } }), 2);
  assert.equal(await p1.sysRolePermission.count(), originalRoles);
  results.push({ id: 'two-real-pg-connections-cross-project-install-single-resource-owner', pass: true });
  const report = { status: 'PASS', at: new Date().toISOString(), checks: results.length, database: 'ai_itrade_test', results };
  writeFileSync(resolve(directory, 'pg-resources.json'), JSON.stringify(report, null, 2) + '\n'); console.log(JSON.stringify({ status: 'PASS', checks: results.length }));
} catch (error) {
  writeFileSync(resolve(directory, 'pg-resources.json'), JSON.stringify({ status: 'FAIL', results, error: error.message }, null, 2) + '\n');
  console.error(error.message); process.exitCode = 1;
} finally {
  try { await main.enable('ai-itrade', actor, 'itrade-pg-restore-enabled'); } finally { await p1.onModuleDestroy(); await p2.onModuleDestroy(); }
}
