import assert from 'node:assert/strict';
import { planCoreResources } from './plan.mjs';
import { provenance } from './resources.mjs';

/** @typedef {import('@prisma/client').PrismaClient} PrismaClient */
/** @typedef {{database: string, user: string, sessionUser: string, serverPort: number, version: string}} Identity */
/** @typedef {{status: string, identity: Identity, provenance: typeof provenance, plan: import('./plan.mjs').Plan, created: number, roleGrantsAdded: 0, existingRowsChanged: 0}} Result */

/** @param {unknown} action @returns {'plan'|'apply'} */
export function validateAction(action) {
  assert.ok(action === 'plan' || action === 'apply', 'Usage: main.mjs [plan|apply]');
  return action;
}

/** Actual entry implementation, with dependencies injectable for isolated tests.
 * Production wiring is main.mjs; its gate is always withTestDatabase. A test
 * replacement is not evidence of Docker, PostgreSQL, authorization or HTTP.
 * @param {{withDatabase: (operation: (identity: Identity, url: string) => Promise<Result>) => Promise<Result>, createPrisma: (url: string) => PrismaClient}} dependencies
 */
export function createRunner({ withDatabase, createPrisma }) {
  /** @param {'plan'|'apply'} [action] */
  return async (action = 'plan') => {
    validateAction(action);
    return withDatabase(async (identity, url) => {
      assert.equal(identity.database, 'ai_itrade_test'); assert.equal(identity.user, 'ai_itrade_test');
      assert.equal(identity.sessionUser, 'ai_itrade_test'); assert.equal(identity.serverPort, 5432);
      assert.match(identity.version, /^16\d{4}$/);
      const prisma = createPrisma(url);
      try {
        return await prisma.$transaction(async tx => {
          if (action === 'plan') await tx.$executeRaw`SET TRANSACTION READ ONLY`;
          const [actual] = /** @type {Identity[]} */ (await tx.$queryRaw`SELECT current_database() AS database,current_user AS "user",session_user AS "sessionUser",inet_server_port() AS "serverPort",current_setting('server_version_num') AS version`);
          assert.deepEqual(actual, identity, 'Prisma connection identity differs from guarded identity');
          if (action === 'apply') {
            // Serialize with existing management writes and direct seed writers.
            // Table locks also protect non-unique parent/ownership predicates.
            // READ COMMITTED takes the snapshot AFTER waiting for these locks,
            // so an earlier identity SELECT cannot leave a stale resource view.
            await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('aij-admin-users-write'))`;
            await tx.$executeRaw`LOCK TABLE public.sys_permission, public.sys_menu IN SHARE ROW EXCLUSIVE MODE`;
          }
          const [permissions, menus] = await Promise.all([
            tx.sysPermission.findMany({ select: { id: true, permissionCode: true, permissionName: true,
              resourceType: true, module: true, action: true, apiPath: true, status: true } }),
            tx.sysMenu.findMany({ select: { id: true, parentId: true, title: true, path: true, icon: true,
              type: true, permissionCode: true, pluginCode: true, sortOrder: true, visible: true, status: true, deletedAt: true } }),
          ]);
          const plan = planCoreResources({ permissions, menus });
          // The complete plan was validated in this transaction BEFORE any create.
          if (action === 'apply') {
            for (const data of plan.permissions) await tx.sysPermission.create({ data });
            for (const data of plan.menus) await tx.sysMenu.create({ data });
          }
          return { status: action === 'apply' ? 'CORE_RESOURCES_APPLIED' : 'CORE_RESOURCES_PLAN',
            identity, provenance, plan, created: action === 'apply' ? plan.changes : 0,
            roleGrantsAdded: /** @type {const} */ (0), existingRowsChanged: /** @type {const} */ (0) };
        }, { isolationLevel: action === 'apply' ? 'ReadCommitted' : 'RepeatableRead', maxWait: 3000, timeout: 10000 });
      } finally { await prisma.$disconnect(); }
    });
  };
}
