import { declaration, directoryId, pagePaths } from './resources.mjs';

/** @typedef {import('./resources.mjs').PermissionData} PermissionData */
/** @typedef {import('./resources.mjs').MenuData} MenuData */
/** @typedef {PermissionData & {id: string}} PermissionRecord */
/** @typedef {Omit<MenuData, 'status'|'visible'|'pluginCode'|'type'> & {status: string, visible: boolean, pluginCode: string|null, type: string, deletedAt: Date|string|null}} MenuRecord */
/** @typedef {{permissions: readonly (Omit<PermissionRecord, 'status'|'resourceType'|'module'|'apiPath'> & {status: string, resourceType: string, module: string, apiPath: string|null})[], menus: readonly MenuRecord[]}} Snapshot */
/** @typedef {{permissions: readonly PermissionData[], menus: readonly MenuData[], unchanged: {permissions: number, menus: number}, changes: number}} Plan */

export class ResourceConflict extends Error {
  /** @param {string} code @param {string} resource */
  constructor(code, resource) { super(code + ': ' + resource); this.name = 'ResourceConflict'; this.code = code; this.resource = resource; }
}
/** @param {string} code @param {string} resource @returns {never} */
function reject(code, resource) { throw new ResourceConflict(code, resource); }
/** @param {object} actual @param {object} expected @param {readonly string[]} keys */
function matches(actual, expected, keys) {
  const a = /** @type {Record<string, unknown>} */ (actual), b = /** @type {Record<string, unknown>} */ (expected);
  return keys.every(key => Object.hasOwn(a, key) && a[key] === b[key]);
}

/** @param {readonly object[]} rows @param {readonly object[]} canonical @param {string} identity @param {string} kind */
function exactRows(rows, canonical, identity, kind) {
  const seen = new Set();
  for (const row of rows) {
    if (row === null || typeof row !== 'object' || Array.isArray(row)) reject('DECLARATION_SCOPE', kind);
    const record = /** @type {Record<string, unknown>} */ (row);
    const id = record[identity];
    if (seen.has(id)) reject('DECLARATION_DUPLICATE', kind); seen.add(id);
    const expected = canonical.find(value => /** @type {Record<string, unknown>} */ (value)[identity] === id);
    if (!expected || Object.keys(row).length !== Object.keys(expected).length || !matches(row, expected, Object.keys(expected))) reject('DECLARATION_SCOPE', kind);
  }
}

/** Reject caller extensions, extra fields and alternate paths. No external
 * manifest/route/permission input is accepted by the CLI.
 * @param {import('./resources.mjs').Declaration} candidate
 */
export function validateDeclaration(candidate) {
  if (candidate?.menus?.length !== pagePaths.length + 1 || candidate?.permissions?.length !== 10) reject('DECLARATION_SCOPE', 'batch');
  for (const key of /** @type {const} */ (['permissions', 'menus'])) {
    if (!Array.isArray(candidate?.[key]) || candidate[key].length !== declaration[key].length) reject('DECLARATION_SCOPE', key);
  }
  exactRows(candidate.permissions, declaration.permissions, 'permissionCode', 'permission');
  exactRows(candidate.menus, declaration.menus, 'id', 'menu');
  const paths = new Set(candidate.menus.map(row => row.path));
  if (paths.size !== candidate.menus.length || !pagePaths.every(path => paths.has(path))) reject('DECLARATION_SCOPE', 'paths');
  if (candidate.menus.filter(row => row.type === 'directory').length !== 1 || candidate.menus.some(row =>
    row.id === directoryId ? row.type !== 'directory' || row.permissionCode !== null || row.parentId !== null
      : row.type !== 'menu' || !pagePaths.includes(row.path) || row.parentId !== directoryId)) reject('DECLARATION_HIERARCHY', 'menus');
}

/** Pure full-snapshot planner. It returns only insertions after ALL resources
 * have passed validation; it never repairs, reparents or reactivates rows.
 * Identity is the fixed id + unique path pair for this new batch's menus.
 * @param {Snapshot} snapshot @returns {Readonly<Plan>}
 */
export function planCoreResources(snapshot) {
  validateDeclaration(declaration);
  /** @type {PermissionData[]} */ const permissions = [];
  /** @type {MenuData[]} */ const menus = [];
  for (const expected of declaration.permissions) {
    const found = snapshot.permissions.filter(row => row.permissionCode === expected.permissionCode);
    if (found.length > 1) reject('PERMISSION_DUPLICATE', expected.permissionCode);
    const current = found[0];
    if (current) {
      if (!matches(current, expected, ['permissionCode', 'resourceType', 'module', 'action', 'apiPath', 'status'])) reject('PERMISSION_CONFLICT', expected.permissionCode);
      // Names are presentation metadata and may have been customized; preserve.
    } else permissions.push(expected);
  }
  for (const expected of declaration.menus) {
    const found = snapshot.menus.filter(row => row.id === expected.id || row.path === expected.path);
    if (found.length > 1) reject('MENU_ID_PATH_COLLISION', expected.path);
    const current = found[0];
    if (current) {
      if (current.deletedAt !== null || !matches(current, expected,
        ['id', 'path', 'parentId', 'type', 'permissionCode', 'pluginCode', 'status', 'visible'])) reject('MENU_CONFLICT', expected.path);
      // Title, icon and order are user presentation choices, never reconciled.
    } else menus.push(expected);
  }
  // Refuse grafted/unexpected children under our directory or page nodes.
  const ids = new Set(declaration.menus.map(row => row.id));
  for (const row of snapshot.menus) {
    if (row.parentId !== null && ids.has(row.parentId) && !ids.has(row.id)) reject('MENU_FOREIGN_CHILD', directoryId);
  }
  if (snapshot.menus.filter(row => row.deletedAt === null).length + menus.length > 500) reject('MENU_LIMIT', 'menus');
  const unchanged = Object.freeze({ permissions: declaration.permissions.length - permissions.length, menus: declaration.menus.length - menus.length });
  return Object.freeze({ permissions: Object.freeze(permissions), menus: Object.freeze(menus), unchanged, changes: permissions.length + menus.length });
}
