import assert from 'node:assert/strict';
import test from 'node:test';
import { declaration } from './resources.mjs';
import { ResourceConflict, planFileResources, validateDeclaration } from './plan.mjs';
import { declaration as core } from '../core-management-resources/resources.mjs';
import { planCoreResources } from '../core-management-resources/plan.mjs';

const complete = () => ({ permissions: declaration.permissions.map(p => ({ ...p, id: 'existing-permission' })),
  menus: declaration.menus.map(m => ({ ...m, deletedAt: null })) });
const conflict = code => error => error instanceof ResourceConflict && error.code === code;

test('fixed scope is one existing file permission plus a top-level menu, with inert immutable declaration', () => {
  validateDeclaration(declaration);
  assert.deepEqual(declaration.permissions, [{ permissionCode: 'admin.file.read', permissionName: 'AIJ 文件查看', resourceType: 'api',
    module: 'core', action: 'read-files', apiPath: '/api/admin/files', status: 'active' }]);
  assert.deepEqual(declaration.menus, [{ id: 'itrade-base-files', parentId: null, title: '附件管理', path: '/auth/files',
    icon: null, type: 'menu', permissionCode: 'admin.file.read', pluginCode: null, sortOrder: 110, visible: true, status: 'active' }]);
  assert.ok(Object.isFrozen(declaration) && Object.isFrozen(declaration.menus) && Object.isFrozen(declaration.menus[0]));
});

test('arbitrary declarations, extra fields, foreign parents and role writes are rejected', () => {
  for (const value of [null, [], {}, { ...declaration, roles: [] }]) assert.throws(() => validateDeclaration(value), conflict('DECLARATION_SCOPE'));
  for (const mutate of [
    d => { d.permissions.push(d.permissions[0]); }, d => { d.permissions[0].permissionCode = 'admin.file.manage'; },
    d => { d.permissions[0].action = 'manage-files'; }, d => { d.menus[0].parentId = 'itrade-core-management-directory'; },
    d => { d.menus[0].path = '/auth/foreign'; }, d => { d.menus[0].roles = { create: [] }; },
    d => { d.menus[0].permissionCode = null; }, d => { d.menus[0] = null; },
  ]) { const value = structuredClone(declaration); mutate(value); assert.throws(() => validateDeclaration(value), conflict('DECLARATION_SCOPE')); }
});

test('empty snapshot plans exactly two insertions, full repeat is unchanged and preserves local presentation', () => {
  const empty = { permissions: [], menus: [] }, first = planFileResources(empty);
  assert.equal(first.changes, 2); assert.deepEqual(empty, { permissions: [], menus: [] });
  const full = complete(); full.permissions[0].permissionName = '自定义文件权限'; full.menus[0].title = '自定义附件';
  full.menus[0].icon = 'PaperClipOutlined'; full.menus[0].sortOrder = 112;
  const before = structuredClone(full);
  assert.equal(planFileResources(full).changes, 0); assert.deepEqual(full, before);
  assert.ok(Object.isFrozen(first) && Object.isFrozen(first.permissions));
});

test('permission authority drift or disabled definition never gets repaired', () => {
  for (const [key, value] of Object.entries({ status: 'disabled', module: 'ai-itrade', resourceType: 'menu', action: 'invented', apiPath: '/api/foreign' })) {
    const full = complete(); full.permissions[0][key] = value;
    assert.throws(() => planFileResources(full), conflict('PERMISSION_CONFLICT'));
  }
  const duplicate = complete(); duplicate.permissions.push({ ...duplicate.permissions[0], id: 'other' });
  assert.throws(() => planFileResources(duplicate), conflict('PERMISSION_DUPLICATE'));
});

test('id/path, ownership, visibility, state and tombstones fail closed before any partial plan', () => {
  for (const [key, value] of Object.entries({ id: 'foreign', path: '/auth/other', parentId: 'itrade-core-management-directory',
    permissionCode: 'admin.user.manage', pluginCode: 'ai-itrade', type: 'directory', visible: false, status: 'disabled', deletedAt: new Date() })) {
    const full = complete(); full.menus[0][key] = value; full.permissions = [];
    assert.throws(() => planFileResources(full), conflict('MENU_CONFLICT'));
  }
  const split = complete(); split.menus.push({ ...split.menus[0], id: 'other' });
  assert.throws(() => planFileResources(split), conflict('MENU_ID_PATH_COLLISION'));
  const child = complete(); child.menus.push({ ...child.menus[0], id: 'child', path: '/child', parentId: 'itrade-base-files', deletedAt: new Date() });
  assert.throws(() => planFileResources(child), conflict('MENU_FOREIGN_CHILD'));
});

test('file menu leaves B fixed directory unchanged and its planner remains idempotent', () => {
  const snapshot = { permissions: [...core.permissions, ...declaration.permissions].map((p, i) => ({ ...p, id: 'p-' + i })),
    menus: [...core.menus, ...declaration.menus].map(m => ({ ...m, deletedAt: null })) };
  const before = structuredClone(snapshot);
  assert.equal(planCoreResources(snapshot).changes, 0); assert.equal(planFileResources(snapshot).changes, 0);
  assert.deepEqual(snapshot, before);
  snapshot.menus.at(-1).parentId = 'itrade-core-management-directory';
  assert.throws(() => planCoreResources(snapshot), { code: 'MENU_FOREIGN_CHILD' });
});

test('existing 500 active menus block insertion, tombstones do not consume active limit', () => {
  const menus = Array.from({ length: 500 }, (_, i) => ({ ...declaration.menus[0], id: 'other-' + i, path: '/other/' + i, deletedAt: null }));
  assert.throws(() => planFileResources({ permissions: [], menus }), conflict('MENU_LIMIT'));
  menus[0].deletedAt = new Date(); assert.equal(planFileResources({ permissions: [], menus }).changes, 2);
});
