import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
const run = (cmd, args) => execFileSync(cmd, args, { cwd: process.cwd(), stdio: 'inherit' });
const api = files => run('pnpm', ['--filter', '@aij/api', 'exec', 'node', '--test', '-r', 'ts-node/register', ...files]);
const web = files => run(process.execPath, ['--test', ...files]);
const rootApi = 'src/plugins/ai-itrade/', rootWeb = 'apps/web/app/ai-itrade/_components/';
const read = name => JSON.parse(readFileSync('.artifacts/itrade-test/' + name, 'utf8'));
switch (process.argv[2]) {
  case 'indexed':
    api([rootApi + 'indexed-knowledge-questions/indexed-knowledge-questions.test.ts', 'src/plugins/aij-ai/knowledge-application/indexed-evidence.test.ts']);
    web([rootWeb + 'indexed-knowledge-questions/indexed-knowledge-questions.test.mjs', rootWeb + 'indexed-knowledge-questions/pure.test.mjs']); break;
  case 'plan-copy':
    api([rootApi + 'marketing-plan-generation/marketing-plan-generation.test.ts']); web([rootWeb + 'marketing-plan-generation/contract.test.mjs']); break;
  case 'audit-export':
    api(readdirSync('apps/api/' + rootApi + 'enterprise-audit-export').filter(f => !f.startsWith('._') && f.endsWith('.test.ts')).map(f => rootApi + 'enterprise-audit-export/' + f));
    web(readdirSync(rootWeb + 'enterprise-audit-export').filter(f => !f.startsWith('._') && f.endsWith('.test.mjs')).map(f => rootWeb + 'enterprise-audit-export/' + f)); break;
  case 'tools': web(readdirSync('scripts/ai-itrade/b21-contract-tools').filter(f => !f.startsWith('._') && f.endsWith('.test.mjs')).map(f => 'scripts/ai-itrade/b21-contract-tools/' + f)); break;
  case 'owners': api(['src/plugins/aij-ai/knowledge-application/owner.test.ts', rootApi + 'marketing-generation/marketing-generation.test.ts',
    rootApi + 'business-access/business-access.test.ts', rootApi + 'admin-access/admin-business-access.test.ts', rootApi + 'enterprise-knowledge-runtime/enterprise-knowledge-runtime.test.ts', rootApi + 'admin-ledger/admin-ledger.test.ts']); break;
  case 'host': web([rootWeb + 'marketing-workbench/marketing-workbench.test.mjs', rootWeb + 'marketing-workbench/marketing-tasks.test.mjs']); break;
  case 'lint': {
    const tracked = execFileSync('git', ['diff', '--name-only', 'e459d468457a0556fc4336b1405230d57bf96b1b'], { encoding: 'utf8' });
    const untracked = execFileSync('git', ['ls-files', '--others', '--exclude-standard'], { encoding: 'utf8' });
    const files = [...new Set((tracked + '\n' + untracked).split('\n').filter(f => !f.split('/').some(x => x.startsWith('._')) && /\.(?:ts|tsx|mjs|cjs)$/.test(f)))];
    assert.ok(files.length); run('pnpm', ['exec', 'eslint', ...files, '--max-warnings=0']); break;
  }
  case 'evidence': {
    for (const name of ['B21-http.json', 'B21-safety-http.json', 'B21-native.json']) assert.equal(read(name).status, 'PASS', name);
    const budget = read('B21-model-accounting.json'); assert.equal(budget.status, 'PASS');
    assert.ok(budget.newModelRequests >= 3 && budget.newModelRequests <= 4);
    assert.ok(BigInt(budget.newFeesNanos) <= 50000000n); assert.ok(budget.cumulativeSlots <= 48);
    assert.equal(budget.originalHistoryUnknownAndReservationsPreserved, true); break;
  }
  default: throw new Error('Unknown B21 check');
}
