import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { declaration, pagePaths } from './resources.mjs';

const read = path => readFileSync(new URL('../../../' + path, import.meta.url), 'utf8');

test('permission projection matches audited existing fixed definitions, including the non-exported admin seed literal', () => {
  assert.deepEqual(declaration.permissions.map(row => [row.permissionCode, row.action, row.apiPath]), [
    ['admin.user.manage', 'manage-admin-users', '/api/admin/users'],
    ['admin.role.manage', 'manage-roles', '/api/admin/roles'],
    ['admin.permission.manage', 'manage-permissions', '/api/admin/permissions'],
    ['admin.client.read', 'read-client-directory', '/api/admin/clients'],
    ['admin.client.manage', 'change-client-account-status', '/api/admin/clients/status'],
    ['admin.dict.read', 'read-dictionaries', '/api/admin/dicts'],
    ['admin.dict.manage', 'manage-dictionaries', '/api/admin/dicts'],
    ['admin.config.manage', 'manage-configuration', '/api/admin/scoped-configs'],
    ['admin.secret.manage', 'manage-secret-references', '/api/admin/secret-references'],
    ['admin.log.read', 'read-audit-logs', '/api/admin/logs'],
  ]);
  assert.ok(declaration.permissions.every(row => row.resourceType === 'api' && row.module === 'core'));
  const seed = read('scripts/database/seed.mjs');
  assert.ok(seed.includes('{ code: adminPolicy.ADMIN_USERS_PERMISSION, name: "AIJ 管理员基础管理", action: "manage-admin-users", path: "/api/admin/users" }'));
  assert.match(seed, /async function registerDefinition\(client, definition\)[\s\S]+?VALUES \(\$1,\$2,\$3,'api','core',\$4,\$5,CURRENT_TIMESTAMP\)/);
});

test('six declaration permissions match actual page guards and menu availability; directory path is storage only', () => {
  const availability = read('apps/api/src/menus/menu-availability.service.ts');
  for (const path of pagePaths) {
    const row = declaration.menus.find(row => row.path === path);
    assert.match(read('apps/web/app' + path + '/page.tsx'), new RegExp('AdminShell permission="' + row.permissionCode.replaceAll('.', '\\.') + '"'));
    assert.ok(availability.includes('"' + path + '"'));
    assert.equal(row.pluginCode, null);
  }
  const directory = declaration.menus.find(row => row.type === 'directory');
  assert.ok(!availability.includes('"' + directory.path + '"'));
  const service = read('apps/api/src/menus/menus.service.ts');
  assert.ok(service.includes('path: row.type === "directory" ? null : row.path'));
  assert.ok(service.includes('granted.has(row.permissionCode) && this.availability.pageAvailable(row.path, row.pluginCode)'));
  assert.ok(service.includes('row.type === "directory" ? row.permissionCode === null'));
});

test('production entry delegates to existing test target guard; actual schema has no permission tombstone field', () => {
  const main = read('scripts/ai-itrade/core-management-resources/main.mjs');
  assert.ok(main.includes("const databaseModule = '../test-database.mjs'"));
  assert.ok(main.includes('withTestDatabase((_client, identity, values) => operation(identity, values.TEST_DATABASE_URL))'));
  const guard = read('scripts/ai-itrade/test-database.mjs');
  assert.ok(guard.includes('loadTestState()')); assert.ok(guard.includes('inspectTestResources(owner)'));
  assert.ok(guard.includes('identity.sessionUser, profile.user'));
  const target = read('scripts/ai-itrade/test-config.mjs');
  for (const fragment of ["port: 55440", "database: 'ai_itrade_test'", "container: 'ai-itrade-test-postgres'", "volume: 'ai-itrade-test-postgres-data'", "url.hostname, '127.0.0.1'"]) assert.ok(target.includes(fragment));
  const schema = read('apps/api/prisma/schema.prisma');
  const permission = schema.match(/model SysPermission \{([\s\S]*?)\n\}/)[1];
  assert.ok(!permission.includes('deletedAt'));
  const menu = schema.match(/model SysMenu \{([\s\S]*?)\n\}/)[1];
  assert.match(menu, /path\s+String\s+@unique/); assert.ok(menu.includes('deletedAt'));
});
