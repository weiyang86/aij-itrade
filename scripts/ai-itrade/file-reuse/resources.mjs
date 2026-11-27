import files from '../../file-policy.cjs';

/** @typedef {{permissionCode: string, permissionName: string, resourceType: string, module: string, action: string, apiPath: string|null, status: string}} PermissionData */
/** @typedef {{id: string, parentId: string|null, title: string, path: string, icon: string|null, type: string, permissionCode: string|null, pluginCode: string|null, sortOrder: number, visible: boolean, status: string}} MenuData */
/** @typedef {{permissions: readonly PermissionData[], menus: readonly MenuData[]}} Declaration */

export const provenance = Object.freeze({ issue: '865-173', task: 'task_7a5fbee0470d',
  dispatch: 'ctx_152d36915d71', run: 'run_ea85fb033593',
  baseline: '579c9b8d34287222ba972056a412aaad5f861406',
  foundation: '224a2d3735ca20579b1fe2603bfb228b07a51c16' });

const definition = files.FILE_READ_DEFINITION;
/** Fixed existing api/core definition, matching database/seed.mjs. No grants. @type {Readonly<Declaration>} */
export const declaration = Object.freeze({
  permissions: Object.freeze([Object.freeze({ permissionCode: definition.code, permissionName: definition.name,
    resourceType: 'api', module: 'core', action: definition.action, apiPath: definition.path, status: 'active' })]),
  menus: Object.freeze([Object.freeze({ id: 'itrade-base-files', parentId: null, title: '附件管理',
    path: '/auth/files', icon: null, type: 'menu', permissionCode: files.FILE_READ_PERMISSION,
    pluginCode: null, sortOrder: 110, visible: true, status: 'active' })]),
});
