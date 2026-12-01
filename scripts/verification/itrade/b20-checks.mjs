import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
const run = (cmd, args) => execFileSync(cmd, args, { cwd: process.cwd(), stdio: 'inherit' });
const api = args => run('pnpm', ['--filter', '@aij/api', 'exec', ...args]);
const apiTests = files => api(['node', '--test', '-r', 'ts-node/register', ...files]);
const web = dir => run(process.execPath, ['--test', ...readdirSync(dir).filter(f => !f.startsWith('._') && f.endsWith('.test.mjs')).map(f => dir + '/' + f)]);
const read = name => JSON.parse(readFileSync('.artifacts/itrade-test/' + name, 'utf8'));
switch (process.argv[2]) {
  case 'index':
    apiTests(['test/ai-itrade-knowledge-index.test.ts', 'test/ai-itrade-knowledge-index-sql.test.ts']);
    api(['tsc', '-p', 'src/plugins/ai-itrade/knowledge-index/tsconfig.json', '--noEmit']); break;
  case 'plan':
    apiTests(['test/ai-itrade-marketing-plan.test.ts']);
    api(['tsc', '-p', 'src/plugins/ai-itrade/marketing-plan/tsconfig.json', '--noEmit']); break;
  case 'index-ui': web('apps/web/app/ai-itrade/_components/knowledge-index'); break;
  case 'plan-ui': web('apps/web/app/ai-itrade/_components/marketing-plan'); break;
  case 'original-owners':
    apiTests(['src/plugins/aij-ai/knowledge-application/owner.test.ts', 'src/plugins/aij-ai/ai-center-request-limit.test.ts',
      'src/plugins/ai-itrade/business-access/business-access.test.ts']); break;
  case 'sdk': run('pnpm', ['--filter', '@aij/sdk', 'build']); run(process.execPath, ['--test', 'packages/sdk/test/contracts-sdk.test.mjs']); break;
  case 'host': run(process.execPath, ['--test', 'apps/web/app/ai-itrade/_components/marketing-workbench/marketing-workbench.test.mjs',
    'apps/web/app/ai-itrade/_components/marketing-workbench/marketing-tasks.test.mjs']); break;
  case 'lint': {
    const changed = execFileSync('git', ['diff', '--name-only', '447e79a77c5a81137f956e7e89059e0aa9668ce4'], { encoding: 'utf8' });
    const added = execFileSync('git', ['ls-files', '--others', '--exclude-standard'], { encoding: 'utf8' });
    const files = [...new Set((changed + '\n' + added).split('\n').filter(f => !f.split('/').some(x => x.startsWith('._')) && /\.(?:mjs|cjs|ts|tsx)$/.test(f)))];
    assert.ok(files.length); run('pnpm', ['exec', 'eslint', ...files, '--max-warnings=0']); break;
  }
  case 'evidence': {
    for (const file of ['B20-index-http.json', 'B20-index-lifecycle-http.json', 'B20-plan-preflight.json', 'B20-plan-http.json', 'B20-native.json', 'B20-pool-cold.json']) {
      const item = read(file); assert.equal(item.status, 'PASS', file);
      if (item.requests) assert.ok(item.requests.length && item.requests.every(r => r.pass), file);
    }
    const budget = read('B20-budget-period.json'); assert.equal(budget.sameLedgerAcrossActualCalendarMonth, true);
    assert.equal(budget.rollbackPreservedExactLedgerAndSlots, true);
    const model = read('B20-model-accounting.json'); assert.equal(model.status, 'PASS');
    assert.ok(model.newModelRequests >= 1 && model.newModelRequests <= 2);
    assert.ok(BigInt(model.newFeesNanos) <= 50000000n); assert.equal(model.budget.cumulativeSlots <= 44, true);
    assert.equal(model.originalHistoryUnknownAndReservationsPreserved, true);
    console.log(JSON.stringify({ status: 'PASS', evidence: 'REAL_HTTP_NATIVE_AND_ORIGINAL_MODEL', finalSameHeadPng: 'REQUIRED_SEPARATELY' })); break;
  }
  default: throw new Error('Unknown B20 check');
}
