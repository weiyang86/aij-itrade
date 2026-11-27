import admin from '../../admin-policy.cjs';
import rbac from '../../rbac-policy.cjs';
import clients from '../../client-directory-policy.cjs';
import dictionaries from '../../dictionary-policy.cjs';
import configuration from '../../configuration-policy.cjs';
import secrets from '../../secret-policy.cjs';
import audit from '../../audit-policy.cjs';
import base from '../../base-policy.cjs';

/** @typedef {{permissionCode: string, permissionName: string, resourceType: 'api', module: 'core', action: string, apiPath: string, status: 'active'}} PermissionData */
/** @typedef {{id: string, parentId: string|null, title: string, path: string, icon: string|null, type: 'directory'|'menu', permissionCode: string|null, pluginCode: null, sortOrder: number, visible: true, status: 'active'}} MenuData */
/** @typedef {{permissions: readonly PermissionData[], menus: readonly MenuData[]}} Declaration */

export const provenance = Object.freeze({
  issue: '865-170', task: 'task_bb52f1a08d54', dispatch: 'ctx_30896d73a7bd', run: 'run_ea85fb033593',
  sourceSha: '260e8f3d137af3ecb134a70e81b67e3ee507bb82',
});

/** Exact api/core mapping from scripts/database/seed.mjs registerDefinition and
 * ai-itrade/test-seed.mjs; never infer action or path from a permission name.
 * @param {{code: string, name: string, action: string, path: string}} definition
 * @returns {Readonly<PermissionData>}
 */
function permission(definition) {
  return Object.freeze({ permissionCode: definition.code, permissionName: definition.name,
    resourceType: 'api', module: 'core', action: definition.action, apiPath: definition.path, status: 'active' });
}

// admin-policy exports only its code. The complete fixed definition below is the
// exact existing seed.mjs:171 literal, checked against that source by source.test.
const definitions = [
  { code: admin.ADMIN_USERS_PERMISSION, name: 'AIJ 管理员基础管理', action: 'manage-admin-users', path: '/api/admin/users' },
  ...rbac.RBAC_DEFINITIONS.filter(row => row.code === rbac.RBAC_ROLE_PERMISSION || row.code === rbac.RBAC_PERMISSION_PERMISSION),
  clients.CLIENT_DIRECTORY_READ_DEFINITION, clients.CLIENT_ACCOUNT_MANAGE_DEFINITION,
  dictionaries.DICTIONARY_READ_DEFINITION, dictionaries.DICTIONARY_DEFINITION,
  configuration.CONFIGURATION_DEFINITION, secrets.SECRET_DEFINITION, audit.AUDIT_DEFINITION,
];

export const directoryId = 'itrade-core-management-directory';
/** @type {Readonly<MenuData>} */
const directory = Object.freeze({ id: directoryId, parentId: null, title: '核心管理',
  // SysMenu.path is required/unique even for a directory. MenusService.mine
  // projects its path to null; this storage key is never a new application route.
  path: '/auth/core-management', icon: null, type: 'directory', permissionCode: null,
  pluginCode: null, sortOrder: 100, visible: true, status: 'active' });

const pages = [
  ...base.BASE_DEVELOPMENT_MENUS.map(row => ({ ...row, key: row.path.slice('/auth/'.length) })),
  { key: 'clients', path: '/auth/clients', title: '客户账号', permission: clients.CLIENT_DIRECTORY_READ_PERMISSION, order: 25 },
  { key: 'configuration', path: '/auth/configuration', title: '项目配置', permission: configuration.CONFIGURATION_PERMISSION, order: 35 },
].sort((a, b) => a.order - b.order);

/** @type {Readonly<Declaration>} */
export const declaration = Object.freeze({
  permissions: Object.freeze(definitions.map(permission)),
  menus: Object.freeze([directory, ...pages.map((page) => Object.freeze(/** @type {MenuData} */ ({
    id: 'itrade-core-menu-' + page.key, parentId: directoryId, title: page.title, path: page.path,
    icon: null, type: 'menu', permissionCode: page.permission, pluginCode: null,
    sortOrder: page.order, visible: true, status: 'active',
  }))) ]),
});

export const pagePaths = Object.freeze([
  '/auth/admin-users', '/auth/roles', '/auth/clients', '/auth/dictionaries', '/auth/configuration', '/auth/audit-logs',
]);
