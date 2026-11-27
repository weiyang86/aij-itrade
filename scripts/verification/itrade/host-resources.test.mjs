import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
require('ts-node').register({ project: 'apps/api/tsconfig.json', transpileOnly: true });
const { PluginLifecycleService } = require('../../../apps/api/src/plugin-runtime/plugin-lifecycle.service.ts');
const { PluginCatalog } = require('../../../apps/api/src/plugin-runtime/plugin-catalog.ts');
const { iTradePluginRegistration: registration } = require('../../../apps/api/src/plugins/ai-itrade/ai-itrade-plugin.ts');
const { validatePluginManifest } = require('../../../apps/api/src/plugin-runtime/plugin-manifest.ts');
const { TRUSTED_PLUGINS } = require('../../../apps/api/src/plugin-runtime/trusted-plugins.ts');
const { LAUNCH_PLUGIN_CODES } = await import('../../plugin-launch-policy.mjs');

// Transaction model tests only. These prove service ordering/rollback intent, never PostgreSQL locking or DB acceptance.
function harness(manifest = registration.manifest) {
  let state = { permissions: [], menus: [], installations: [], operations: [], audits: [] };
  const locks = [];
  const delegate = (rows, key) => ({
    findUnique: async ({ where }) => rows.find(row => row[key] === where[key]) ?? null,
    create: async ({ data }) => { const row = { id: 'id-' + rows.length, status: 'active', visible: true, deletedAt: null, ...data }; rows.push(row); return row; },
    update: async ({ where, data }) => { const row = rows.find(row => row.id === where.id); Object.assign(row, data); return row; }
  });
  const access = {
    write: async (_actor, required, operation) => {
      assert.deepEqual(required, ['admin.plugin.manage']);
      const draft = structuredClone(state);
      const tx = {
        $executeRaw: async (strings, ...values) => { locks.push({ text: strings.join('?'), values }); return 0; },
        projectProfile: { findFirst: async () => ({ id: 'project-a' }) },
        sysPermission: delegate(draft.permissions, 'permissionCode'), sysMenu: delegate(draft.menus, 'path'),
        pluginInstallation: {
          ...delegate(draft.installations, 'id'),
          findUnique: async ({ where }) => draft.installations.find(row => row.pluginCode === where.projectId_pluginCode.pluginCode) ?? null
        },
        pluginOperation: { create: async ({ data }) => draft.operations.push(data) }
      };
      const value = await operation(tx, { id: 'real-gate-test-actor' });
      state = draft; return value;
    },
    audit: async (_tx, _actor, _id, action) => { /* audit call is checked separately via operation count */ assert.equal(action, 'install'); }
  };
  const service = new PluginLifecycleService({}, access, { getOrThrow: key => key === 'projectId' ? 'itrade' : 'test' }, new PluginCatalog(new Map([['ai-itrade', { ...registration, manifest }]])));
  return { service, state: () => state, locks, set: value => { state = { ...state, ...value }; } };
}

test('catalog, launch list and exact host route exceptions agree without relaxing other plugins', () => {
  assert.ok(TRUSTED_PLUGINS.has('ai-itrade')); assert.ok(LAUNCH_PLUGIN_CODES.includes('ai-itrade'));
  assert.equal(TRUSTED_PLUGINS.get('ai-itrade').module, registration.module);
  assert.doesNotThrow(() => validatePluginManifest(registration.manifest));
  for (const path of ['/ai-itrade/child', '/admin/plugins/ai-itrade/child', '/ai-itrade?x=1', '/admin/plugins/ai-itrade/../other', '/admin/plugins/other']) {
    assert.throws(() => validatePluginManifest({ ...registration.manifest, frontendRoutes: [{ path }] }));
  }
  assert.throws(() => validatePluginManifest({ ...registration.manifest, code: 'another-plugin', permissions: [], menus: [], frontendRoutes: [{ path: '/ai-itrade' }] }));
});

test('install atomically registers resources once, uses a global lock and does not touch grants', async () => {
  const h = harness();
  assert.equal((await h.service.install('ai-itrade', '0.1.0', 'actor')).status, 'installed');
  const once = structuredClone(h.state());
  await h.service.install('ai-itrade', '0.1.0', 'actor');
  assert.deepEqual(h.state(), once);
  assert.equal(h.state().permissions.length, 1); assert.equal(h.state().menus.length, 1); assert.equal(h.state().operations.length, 1);
  assert.ok(h.locks.some(lock => lock.values.includes('plugin-resources:v1')));
  assert.deepEqual(Object.keys(h.state()).sort(), ['audits', 'installations', 'menus', 'operations', 'permissions']);
});

test('permission/menu collisions, disabled/deleted resources and foreign parents fail without partial installation', async () => {
  for (const kind of ['permission', 'menu', 'disabled-permission', 'disabled-menu', 'deleted-menu', 'parent']) {
    const h = harness(); await h.service.install('ai-itrade', '0.1.0', 'actor');
    const state = structuredClone(h.state()); state.installations = []; state.operations = [];
    if (kind === 'permission') state.permissions[0].apiPath = '/api/other';
    if (kind === 'disabled-permission') state.permissions[0].status = 'disabled';
    if (kind === 'menu') state.menus[0].pluginCode = 'other-plugin';
    if (kind === 'disabled-menu') state.menus[0].status = 'disabled';
    if (kind === 'deleted-menu') state.menus[0].deletedAt = new Date();
    if (kind === 'parent') state.menus[0].parentId = 'foreign-parent';
    h.set(state);
    const before = structuredClone(h.state());
    await assert.rejects(h.service.install('ai-itrade', '0.1.0', 'actor'), /namespace occupied/);
    assert.deepEqual(h.state(), before, kind + ' must roll back');
  }
});

test('a late menu collision rolls back a new permission and installation together', async () => {
  const h = harness(); h.set({ menus: [{ id: 'occupied', path: '/admin/plugins/ai-itrade', pluginCode: 'other' }] });
  const before = structuredClone(h.state());
  await assert.rejects(h.service.install('ai-itrade', '0.1.0', 'actor'), /namespace occupied/);
  assert.deepEqual(h.state(), before);
});
