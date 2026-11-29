import assert from 'node:assert/strict';
import { lstatSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { executeAcceptance } from './acceptance.mjs';
import { plan, samples } from './samples.mjs';

export function parseArgs(args) {
  if (args.length === 0 || (args.length === 1 && args[0] === 'plan')) return { execute: false };
  assert.equal(args[0], '--execute', 'Only --execute enables effects');
  const options = { execute: true, session: 'b12-five' }, seen = new Set();
  for (let index = 1; index < args.length; index += 2) {
    const key = args[index], value = args[index + 1];
    assert.ok(['--session', '--language', '--review'].includes(key) && !seen.has(key) && value && !value.startsWith('--'));
    seen.add(key);
    if (key === '--session') { assert.match(value, /^[a-z0-9-]{1,16}$/); options.session = value; }
    if (key === '--language') { assert.ok(samples.some(s => s.code === value)); options.languages = [value]; }
    if (key === '--review') options.reviewPath = resolve(value);
  }
  return options;
}

export async function runCli(args, { openPorts, readReviews, output = console.log } = {}) {
  const options = parseArgs(args);
  if (!options.execute) { output(JSON.stringify(plan(), null, 2)); return 0; }
  // Review syntax is checked before opening the original helper, credentials, sessions or network.
  const reviews = options.reviewPath ? (readReviews ?? (file => {
    const info = lstatSync(file); assert.ok(info.isFile() && !info.isSymbolicLink() && info.size <= 2 ** 20);
    return JSON.parse(readFileSync(file, 'utf8'));
  }))(options.reviewPath) : {};
  assert.ok(reviews && typeof reviews === 'object' && !Array.isArray(reviews));
  assert.ok(Object.keys(reviews).every(code => samples.some(s => s.code === code)));
  const ports = await (openPorts ?? (async session => {
    const { createRootPorts } = await import('./root-ports.mjs');
    return createRootPorts(session);
  }))(options.session);
  const state = await executeAcceptance(ports, { ...options, reviews });
  output(JSON.stringify({ status: state.status, lastSelection: state.lastSelection, checkpointPath: ports.checkpointPath,
    rows: Object.fromEntries(Object.entries(state.rows).map(([code, row]) => [code, {
      language: row.language, status: row.status, recordId: row.recordId, sourceRevision: row.sourceRevision,
      generationId: row.generationId, runId: row.runId, original: row.original, originalObserved: row.originalObserved, observed: row.observed,
      generatedSha256: row.generatedSha256, savedEditRevision: row.savedEditRevision, export: row.export, failure: row.failure,
    }])), remainingAcceptance: state.remainingAcceptance }, null, 2));
  return state.status === 'FAIL' ? 1 : state.status === 'HTTP_CHAIN_VERIFIED' ? 0 : 2;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try { process.exitCode = await runCli(process.argv.slice(2)); }
  catch { console.error(JSON.stringify({ status: 'FAIL', code: 'CLI_OR_ROOT_PORT_FAILURE', rawErrorReported: false })); process.exitCode = 1; }
}
