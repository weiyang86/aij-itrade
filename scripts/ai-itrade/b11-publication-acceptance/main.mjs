import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

/** No runtime/config/environment/HTTP/DB imports until this exact explicit opt-in. */
export async function main(argv) {
  if (!Array.isArray(argv) || argv.length !== 1 || argv[0] !== '--execute') {
    const error = new Error('Usage: node scripts/ai-itrade/b11-publication-acceptance/main.mjs --execute');
    error.code = 'B11_EXPLICIT_EXECUTION_REQUIRED';
    throw error;
  }
  const { execute } = await import('./execute.mjs');
  return execute();
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    const result = await main(process.argv.slice(2));
    console.log(JSON.stringify({ status: result.status, stage: result.stage, checks: result.checks.length,
      requests: result.requests.length, report: '.artifacts/itrade-test/B11-publication-acceptance.json' }));
    if (result.status !== 'PASS') process.exitCode = 1;
  } catch (error) {
    console.error(JSON.stringify({ status: 'REJECTED', reason: error.code === 'B11_EXPLICIT_EXECUTION_REQUIRED'
      ? error.code : 'B11_EXECUTION_UNAVAILABLE' }));
    process.exitCode = 1;
  }
}
