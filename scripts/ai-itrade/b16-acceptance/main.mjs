import assert from 'node:assert/strict';
import { isAbsolute, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { plan, policy } from './plan.mjs';

/** Plan/import is pure. The root private loader is reached only after explicit execution and guard. */
export async function main(argv) {
  if (argv.length === 0 || (argv.length === 1 && argv[0] === '--plan')) return plan();
  assert.ok(argv.length === 3 && argv[0] === '--execute' && argv[1] === '--adapter' && isAbsolute(argv[2]), 'B16_EXPLICIT_EXECUTION_AND_ABSOLUTE_ADAPTER_REQUIRED');
  const adapter = await import(pathToFileURL(argv[2]).href);
  assert.equal(typeof adapter.assertOwnership, 'function', 'B16_ROOT_OWNERSHIP_GUARD_REQUIRED');
  assert.equal(typeof adapter.loadContext, 'function', 'B16_ROOT_PRIVATE_LOADER_REQUIRED');
  const ownership = await adapter.assertOwnership();
  const context = await adapter.loadContext({ ownership, policy });
  assert.equal(context.evidenceMode, 'LIVE_HTTP', 'B16_LIVE_ADAPTER_REQUIRED');
  const { executeHttpMatrix } = await import('./http-matrix.mjs');
  const result = await executeHttpMatrix({ ...context, assertOwnership: adapter.assertOwnership });
  if (context.persist) await context.persist(result);
  return result;
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    const result = await main(process.argv.slice(2));
    console.log(JSON.stringify(result, null, 2));
    if (!['NOT_RUN', 'HTTP_PASS'].includes(result.status)) process.exitCode = 1;
  } catch {
    // No raw exception/context/private adapter body is ever printed.
    console.error(JSON.stringify({ status: 'BLOCKED', reason: 'B16_EXECUTION_OR_OWNERSHIP_UNAVAILABLE', liveHttp: 'NOT_CLAIMED' }));
    process.exitCode = 1;
  }
}
