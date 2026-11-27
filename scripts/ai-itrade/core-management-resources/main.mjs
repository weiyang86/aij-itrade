import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ResourceConflict } from './plan.mjs';
import { createRunner, validateAction } from './runner.mjs';

/** Import is inert. Only the coordinator invokes this guarded DB entry.
 * @param {'plan'|'apply'} [action]
 */
export async function main(action = 'plan') {
  validateAction(action);
  // Lazy imports: invalid CLI arguments and module imports never load test state.
  // The typed boundary keeps strict checking local to this delivery rather than
  // enabling checkJs on the existing database/migration tools it delegates to.
  const databaseModule = '../test-database.mjs';
  const { withTestDatabase } = /** @type {{withTestDatabase: (operation: (client: unknown, identity: import('./runner.mjs').Identity, values: {TEST_DATABASE_URL: string}) => Promise<import('./runner.mjs').Result>) => Promise<import('./runner.mjs').Result>}} */ (await import(databaseModule));
  const require = createRequire(new URL('../../../apps/api/package.json', import.meta.url));
  const { PrismaClient } = /** @type {{PrismaClient: typeof import('@prisma/client').PrismaClient}} */ (require('@prisma/client'));
  return createRunner({
    withDatabase: operation => withTestDatabase((_client, identity, values) => operation(identity, values.TEST_DATABASE_URL)),
    createPrisma: url => new PrismaClient({ datasources: { db: { url } } }),
  })(action);
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    const [action = 'plan', ...extra] = process.argv.slice(2);
    if (extra.length) throw new Error('Unexpected CLI argument');
    console.log(JSON.stringify(await main(validateAction(action))));
  } catch (error) {
    // Never print raw Prisma/pg/fs errors, URLs, SQL values or credentials.
    console.error(JSON.stringify({ status: 'REJECTED', reason: error instanceof ResourceConflict ? error.code : 'CORE_RESOURCES_REJECTED' }));
    process.exitCode = 1;
  }
}
