import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { makeEvidence, parseOptions } from './contract.mjs';

export async function main(args = process.argv.slice(2)) {
  const options = parseOptions(args);
  if (!options.execute) return makeEvidence().result();
  // Private state, credentials, pg and all runtime helpers remain behind the explicit root gate.
  const { execute } = await import('./runtime.mjs');
  return execute(options);
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    const result = await main();
    console.log(JSON.stringify(result));
    if (result.status !== 'PASS' && process.argv.includes('--execute')) process.exitCode = 1;
  } catch {
    console.error(JSON.stringify({ status: 'FAIL', checks: [{ name: 'invocation', status: 'FAIL' }] }));
    process.exitCode = 2;
  }
}
