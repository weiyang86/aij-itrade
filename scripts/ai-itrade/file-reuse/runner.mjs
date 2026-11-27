import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { planFileResources } from './plan.mjs';
import { provenance } from './resources.mjs';

/** @typedef {{database: string, user: string, sessionUser: string, serverPort: number, version: string}} Identity */
/** @typedef {{query: (sql: string, values?: unknown[]) => Promise<{rows: unknown[]}>}} Connection */
/** @typedef {{status: string, identity: Identity, provenance: typeof provenance, plan: import('./plan.mjs').Plan, created: number, roleGrantsAdded: 0, existingRowsChanged: 0}} Result */

export const identitySql = 'SELECT current_database() AS database,current_user AS "user",session_user AS "sessionUser",inet_server_port() AS "serverPort",current_setting(\'server_version_num\') AS version';
/** @param {unknown} action @returns {'plan'|'apply'} */
export function validateAction(action) {
  assert.ok(action === 'plan' || action === 'apply', 'Usage: main.mjs [plan|apply]'); return action;
}
/** @param {Identity} identity */
export function assertIdentity(identity) {
  assert.equal(identity.database, 'ai_itrade_test'); assert.equal(identity.user, 'ai_itrade_test');
  assert.equal(identity.sessionUser, 'ai_itrade_test'); assert.equal(identity.serverPort, 5432);
  assert.match(identity.version, /^16\d{4}$/);
}
/** Same PG connection as withTestDatabase; no arbitrary URL/client CLI inputs.
 * Dependencies are only for target tests, not proof of real PG isolation.
 * @param {{withDatabase: (operation: (client: Connection, identity: Identity) => Promise<Result>) => Promise<Result>}} dependencies
 */
export function createRunner({ withDatabase }) {
  /** @param {'plan'|'apply'} [action] */
  return async (action = 'plan') => {
    validateAction(action);
    return withDatabase(async (client, identity) => {
      assertIdentity(identity);
      await client.query(action === 'plan' ? 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY' : 'BEGIN ISOLATION LEVEL READ COMMITTED');
      try {
        const { rows: [actual] } = await client.query(identitySql);
        assert.deepEqual(actual, identity, 'Transaction identity differs from guarded identity');
        if (action === 'apply') {
          await client.query("SELECT pg_advisory_xact_lock(hashtext('aij-admin-users-write'))");
          await client.query('LOCK TABLE public.sys_permission, public.sys_menu IN SHARE ROW EXCLUSIVE MODE');
        }
        // Read AFTER waiting for locks in READ COMMITTED; no stale snapshot.
        const permissions = await client.query('SELECT id,permission_code AS "permissionCode",permission_name AS "permissionName",resource_type AS "resourceType",module,action,api_path AS "apiPath",status FROM public.sys_permission');
        const menus = await client.query('SELECT id,parent_id AS "parentId",title,path,icon,type,permission_code AS "permissionCode",plugin_code AS "pluginCode",sort_order AS "sortOrder",visible,status,deleted_at AS "deletedAt" FROM public.sys_menu');
        const plan = planFileResources(/** @type {import('./plan.mjs').Snapshot} */ ({ permissions: permissions.rows, menus: menus.rows }));
        if (action === 'apply') {
          for (const p of plan.permissions) await client.query('INSERT INTO public.sys_permission (id,permission_code,permission_name,resource_type,module,action,api_path,status,updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,now())',
            [randomUUID(), p.permissionCode, p.permissionName, p.resourceType, p.module, p.action, p.apiPath, p.status]);
          for (const m of plan.menus) await client.query('INSERT INTO public.sys_menu (id,parent_id,title,path,icon,type,permission_code,plugin_code,sort_order,visible,status,updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,now())',
            [m.id, m.parentId, m.title, m.path, m.icon, m.type, m.permissionCode, m.pluginCode, m.sortOrder, m.visible, m.status]);
        }
        await client.query('COMMIT');
        return { status: action === 'apply' ? 'FILE_RESOURCES_APPLIED' : 'FILE_RESOURCES_PLAN', identity, provenance, plan,
          created: action === 'apply' ? plan.changes : 0, roleGrantsAdded: /** @type {const} */ (0), existingRowsChanged: /** @type {const} */ (0) };
      } catch (error) { await client.query('ROLLBACK'); throw error; }
    });
  };
}
