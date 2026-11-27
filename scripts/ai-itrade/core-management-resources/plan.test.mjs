import assert from 'node:assert/strict';
import test from 'node:test';
import { declaration, directoryId, pagePaths } from './resources.mjs';
import { planCoreResources, ResourceConflict, validateDeclaration } from './plan.mjs';

export function completeSnapshot() {
  return {
    permissions: declaration.permissions.map((row, i) => ({ ...row, id: 'permission-' + i })),
    menus: declaration.menus.map(row => ({ ...row, deletedAt: null })),
  };
}
const conflict = code => error => error instanceof ResourceConflict && error.code === code;

test('fixed declaration permits exactly six page paths and a permissionless directory', () => {
  validateDeclaration(declaration);
  assert.deepEqual([...declaration.menus.filter(row => row.type === 'menu').map(row => row.path)].sort(), [...pagePaths].sort());
  const directory = declaration.menus.find(row => row.id === directoryId);
  assert.equal(directory.permissionCode, null); assert.equal(directory.parentId, null);
  assert.equal(directory.pluginCode, null); assert.equal(directory.type, 'directory');
  assert.equal(declaration.permissions.length, 10);
  assert.ok(!declaration.permissions.some(row => row.permissionCode === 'admin.client.sessions.revoke'));
  for (const path of ['/admin/plugins/ai-itrade', '/auth/secrets', '/auth/clients?all=1', '//auth/clients', 'https://example.test', '/auth/clients/../roles']) {
    const candidate = structuredClone(declaration); candidate.menus[1].path = path;
    assert.throws(() => validateDeclaration(candidate), conflict('DECLARATION_SCOPE'));
  }
});

test('declaration rejects duplicate rows, unknown permissions, hierarchy and injected grants', () => {
  for (const alter of [
    value => { value.permissions[1] = value.permissions[0]; },
    value => { value.menus[2] = value.menus[1]; },
    value => { value.permissions[0].action = 'invented'; },
    value => { value.menus[0].permissionCode = 'admin.role.manage'; },
    value => { value.menus[1].parentId = 'external'; },
    value => { value.menus[1].roles = { create: [{ roleId: 'admin' }] }; },
    value => { value.permissions.pop(); },
    value => { value.permissions[0] = null; },
  ]) {
    const candidate = structuredClone(declaration); alter(candidate);
    assert.throws(() => validateDeclaration(candidate), ResourceConflict);
  }
});

test('empty snapshot plans all inserts; a full repeat has zero changes without mutating input', () => {
  const empty = { permissions: [], menus: [] };
  const first = planCoreResources(empty);
  assert.equal(first.permissions.length, 10); assert.equal(first.menus.length, 7); assert.equal(first.changes, 17);
  assert.deepEqual(empty, { permissions: [], menus: [] });
  const full = completeSnapshot(), before = structuredClone(full);
  assert.equal(planCoreResources(full).changes, 0); assert.deepEqual(full, before);
  assert.ok(Object.isFrozen(first) && Object.isFrozen(first.menus) && Object.isFrozen(first.menus[0]));
});

test('existing permission status and each authority field must match exactly', () => {
  for (const [key, value] of Object.entries({ status: 'disabled', resourceType: 'menu', module: 'ai-itrade', action: 'read', apiPath: '/api/other' })) {
    const snapshot = completeSnapshot(); snapshot.permissions[0][key] = value;
    assert.throws(() => planCoreResources(snapshot), conflict('PERMISSION_CONFLICT'));
  }
  const duplicate = completeSnapshot(); duplicate.permissions.push({ ...duplicate.permissions[0], id: 'duplicate' });
  assert.throws(() => planCoreResources(duplicate), conflict('PERMISSION_DUPLICATE'));
});

test('disabled, hidden, soft-deleted, reparented or foreign-owned menu rejects the entire plan', () => {
  for (const [key, value] of Object.entries({ status: 'disabled', visible: false, deletedAt: '2026-11-28T00:00:00Z',
    parentId: null, type: 'directory', permissionCode: 'admin.role.manage', pluginCode: 'ai-itrade', id: 'foreign-id', path: '/auth/foreign' })) {
    const snapshot = completeSnapshot(); snapshot.menus[1][key] = value;
    assert.throws(() => planCoreResources(snapshot), conflict('MENU_CONFLICT'));
  }
  const directory = completeSnapshot(); directory.menus[0].permissionCode = 'admin.role.manage';
  assert.throws(() => planCoreResources(directory), conflict('MENU_CONFLICT'));
  const disabledDirectory = completeSnapshot(); disabledDirectory.menus[0].status = 'disabled';
  assert.throws(() => planCoreResources(disabledDirectory), conflict('MENU_CONFLICT'));
});

test('id and path split collisions and foreign children cannot be silently adopted', () => {
  const split = completeSnapshot(); split.menus.push({ ...split.menus[1], id: 'other' });
  assert.throws(() => planCoreResources(split), conflict('MENU_ID_PATH_COLLISION'));
  for (const parent of [directoryId, declaration.menus[1].id]) {
    const child = completeSnapshot(); child.menus.push({ ...child.menus[1], id: 'foreign', path: '/foreign', parentId: parent });
    assert.throws(() => planCoreResources(child), conflict('MENU_FOREIGN_CHILD'));
  }
});

test('custom presentation metadata and unrelated plugin menus are preserved, never moved', () => {
  const snapshot = completeSnapshot(); snapshot.permissions[0].permissionName = '本地名称';
  snapshot.menus[0].title = '系统'; snapshot.menus[1].icon = 'TeamOutlined'; snapshot.menus[1].sortOrder = -99;
  snapshot.menus.push({ ...snapshot.menus[1], id: 'plugin-menu', parentId: null, path: '/admin/plugins/ai-itrade', pluginCode: 'ai-itrade', permissionCode: 'plugin.ai-itrade.access' });
  const before = structuredClone(snapshot);
  assert.equal(planCoreResources(snapshot).changes, 0); assert.deepEqual(snapshot, before);
});

test('active menu limit counts unrelated rows before adding new entries', () => {
  const snapshot = { permissions: [], menus: Array.from({ length: 494 }, (_, i) => ({
    ...declaration.menus[1], id: 'other-' + i, path: '/other/' + i, parentId: null, deletedAt: null,
  })) };
  assert.throws(() => planCoreResources(snapshot), conflict('MENU_LIMIT'));
  snapshot.menus[0].deletedAt = new Date();
  assert.equal(planCoreResources(snapshot).changes, 17);
});
