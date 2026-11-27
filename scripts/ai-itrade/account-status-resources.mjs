import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { root } from './test-config.mjs';
import { withTestDatabase } from './test-database.mjs';
import policy from '../client-directory-policy.cjs';

const require = createRequire(resolve(root, 'apps/api/package.json'));
const { PrismaClient } = require('@prisma/client');
/** Register definitions only in the guarded project test DB; never grant a non-super role or revive a disabled permission. */
export async function prepareAccountStatusResources() {
  return withTestDatabase(async (_db, identity, values) => {
    const prisma = new PrismaClient({ datasources: { db: { url: values.TEST_DATABASE_URL } } });
    try {
      const created = await prisma.$transaction(async tx => {
        const [actual] = await tx.$queryRaw`SELECT current_database() AS database,current_user AS username`;
        assert.equal(actual.database, identity.database); assert.equal(actual.username, identity.user);
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('ai-itrade-test-account-status-resources'))`;
        let created = 0;
        for (const definition of [policy.CLIENT_DIRECTORY_READ_DEFINITION, policy.CLIENT_ACCOUNT_MANAGE_DEFINITION]) {
          const current = await tx.sysPermission.findUnique({ where: { permissionCode: definition.code } });
          const data = { permissionCode: definition.code, permissionName: definition.name, resourceType: 'api', module: 'core', action: definition.action, apiPath: definition.path, status: 'active' };
          if (current) {
            for (const key of ['permissionCode', 'resourceType', 'module', 'action', 'apiPath', 'status']) assert.equal(current[key], data[key], 'Permission collision or inactive definition; not reactivating');
          } else { await tx.sysPermission.create({ data }); created++; }
        }
        return created;
      });
      return { status: 'RESOURCES_VERIFIED', created, identity, nonSuperRoleGrantsAdded: 0 };
    } finally { await prisma.$disconnect(); }
  });
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try { console.log(JSON.stringify(await prepareAccountStatusResources())); }
  catch (error) { console.error(JSON.stringify({ status: 'REJECTED', code: error.code ?? 'target-or-resource-rejected' })); process.exitCode = 1; }
}
