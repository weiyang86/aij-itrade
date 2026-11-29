// Pure import and invalid arguments never load config, credentials, PG, HTTP or product code.
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ARTIFACT, LIMITS, NOT_RUN, TOPICS, parseArguments } from './plan.mjs';
import { runAcceptance } from './runner.mjs';

export async function main(argv = [], dependencies = {}) {
  const options = parseArguments(argv);
  if (!options.execute) return { status: 'NOT_RUN', artifact: ARTIFACT, realQuestions: 0,
    usage: 'node scripts/ai-itrade/b11-knowledge-acceptance/main.mjs --execute [--questions]',
    limits: LIMITS, topics: TOPICS.map(row => row.name), notRun: NOT_RUN };
  const loadRuntime = dependencies.loadRuntime ?? (() => import('./runtime.mjs'));
  const { createRuntime } = await loadRuntime();
  const runtime = await createRuntime(options);
  const report = await runAcceptance(runtime, options);
  await runtime.persist(report);
  return report;
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    const result = await main(process.argv.slice(2));
    console.log(JSON.stringify({ status: result.status, artifact: result.artifact,
      sourceIds: result.sourceIds ?? [], questionIds: result.questionIds ?? [], ...(result.usage ? { usage: result.usage } : {}) }));
    if (['FAIL', 'INCOMPLETE'].includes(result.status)) process.exitCode = 1;
  } catch {
    console.error(JSON.stringify({ status: 'REJECTED', reason: 'Invalid arguments or original guarded runtime unavailable' }));
    process.exitCode = 1;
  }
}
