import { declaration } from './resources.mjs';

/** @typedef {import('./resources.mjs').PermissionData} PermissionData */
/** @typedef {import('./resources.mjs').MenuData} MenuData */
/** @typedef {{permissions: readonly (PermissionData & {id: string})[], menus: readonly (MenuData & {deletedAt: Date|string|null})[]}} Snapshot */
/** @typedef {{permissions: readonly PermissionData[], menus: readonly MenuData[], changes: number, unchanged: {permissions: number, menus: number}}} Plan */

export class ResourceConflict extends Error {
  /** @param {string} code */
  constructor(code) { super(code); this.name = 'ResourceConflict'; this.code = code; }
}
/** @param {object} actual @param {object} expected @param {readonly string[]} keys */
function matches(actual, expected, keys) {
  const a = /** @type {Record<string, unknown>} */ (actual), b = /** @type {Record<string, unknown>} */ (expected);
  return keys.every(key => Object.hasOwn(a, key) && a[key] === b[key]);
}

/** Reject extensions, extra fields, altered identity and alternate hierarchy.
 * @param {unknown} candidate
 */
export function validateDeclaration(candidate) {
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) throw new ResourceConflict('DECLARATION_SCOPE');
  const value = /** @type {Record<string, unknown>} */ (candidate);
  if (Object.keys(value).length !== 2) throw new ResourceConflict('DECLARATION_SCOPE');
  for (const key of /** @type {const} */ (['permissions', 'menus'])) {
    const rows = value[key];
    if (!Array.isArray(rows) || rows.length !== 1) throw new ResourceConflict('DECLARATION_SCOPE');
    const row = rows[0], expected = declaration[key][0];
    if (!row || typeof row !== 'object' || Array.isArray(row) || Object.keys(row).length !== Object.keys(expected).length ||
      !matches(row, expected, Object.keys(expected))) throw new ResourceConflict('DECLARATION_SCOPE');
  }
}

/** Full snapshot, insert-only plan. Preserve presentation customization; never
 * repair identity/ownership/status, reactivate, undelete, reparent or grant.
 * @param {Snapshot} snapshot @returns {Readonly<Plan>}
 */
export function planFileResources(snapshot) {
  validateDeclaration(declaration);
  const permission = declaration.permissions[0], menu = declaration.menus[0];
  const foundPermissions = snapshot.permissions.filter(row => row.permissionCode === permission.permissionCode);
  if (foundPermissions.length > 1) throw new ResourceConflict('PERMISSION_DUPLICATE');
  if (foundPermissions[0] && !matches(foundPermissions[0], permission,
    ['permissionCode', 'resourceType', 'module', 'action', 'apiPath', 'status'])) throw new ResourceConflict('PERMISSION_CONFLICT');
  const foundMenus = snapshot.menus.filter(row => row.id === menu.id || row.path === menu.path);
  if (foundMenus.length > 1) throw new ResourceConflict('MENU_ID_PATH_COLLISION');
  if (foundMenus[0] && (foundMenus[0].deletedAt !== null || !matches(foundMenus[0], menu,
    ['id', 'parentId', 'path', 'type', 'permissionCode', 'pluginCode', 'visible', 'status']))) throw new ResourceConflict('MENU_CONFLICT');
  if (snapshot.menus.some(row => row.parentId === menu.id)) throw new ResourceConflict('MENU_FOREIGN_CHILD');
  const permissions = Object.freeze(foundPermissions.length ? [] : [permission]);
  const menus = Object.freeze(foundMenus.length ? [] : [menu]);
  if (snapshot.menus.filter(row => row.deletedAt === null).length + menus.length > 500) throw new ResourceConflict('MENU_LIMIT');
  return Object.freeze({ permissions, menus, changes: permissions.length + menus.length,
    unchanged: Object.freeze({ permissions: foundPermissions.length, menus: foundMenus.length }) });
}
