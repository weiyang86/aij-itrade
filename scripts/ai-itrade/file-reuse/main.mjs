import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ResourceConflict } from './plan.mjs';
import { createRunner, validateAction } from './runner.mjs';

/** Inert import. Runtime state is loaded only after argument validation.
 * @param {'plan'|'apply'} [action]
 */
export async function main(action = 'plan') {
  validateAction(action);
  const databaseModule = '../test-database.mjs';
  const { withTestDatabase } = /** @type {{withTestDatabase: (operation: (client: import('./runner.mjs').Connection, identity: import('./runner.mjs').Identity) => Promise<import('./runner.mjs').Result>) => Promise<import('./runner.mjs').Result>}} */ (await import(databaseModule));
  return createRunner({ withDatabase: operation => withTestDatabase(operation) })(action);
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    const [action = 'plan', ...extra] = process.argv.slice(2);
    if (extra.length) throw new Error('Unexpected CLI argument');
    console.log(JSON.stringify(await main(validateAction(action))));
  } catch (error) {
    console.error(JSON.stringify({ status: 'REJECTED', reason: error instanceof ResourceConflict ? error.code : 'FILE_RESOURCES_REJECTED' }));
    process.exitCode = 1;
  }
}
