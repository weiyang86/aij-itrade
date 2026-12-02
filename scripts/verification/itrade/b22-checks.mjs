import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
const web = 'apps/web/app/ai-itrade/_components/';
const run = (command, args) => execFileSync(command, args, { stdio: 'inherit' });
const tests = files => run(process.execPath, ['--test', ...files]);
switch (process.argv[2]) {
  case 'marketing': tests(['marketing-workbench/marketing-workbench.test.mjs', 'marketing-workbench/marketing-tasks.test.mjs',
    'marketing-workbench/marketing-generation.test.mjs', 'marketing-plan/contract.test.mjs', 'marketing-plan-generation/contract.test.mjs'].map(path => web + path)); break;
  case 'trade': tests(['trade-workbench/trade-workbench.test.mjs', 'trade-workbench/trade-documents.test.mjs', 'trade-workbench/trade-reports.test.mjs',
    'trade-workbench/recognition.test.mjs', 'trade-workbench/trade-analysis/analysis.test.mjs', 'trade-pdf-import/contract.test.mjs',
    'trade-workbench/workflow.browser.test.mjs'].map(path => web + path)); break;
  case 'knowledge': tests(['enterprise-knowledge/enterprise-knowledge.test.mjs', 'knowledge-index/contract.test.mjs',
    'indexed-knowledge-questions/indexed-knowledge-questions.test.mjs', 'indexed-knowledge-questions/pure.test.mjs'].map(path => web + path)); break;
  case 'assembly': tests([web + 'shell/shell.test.cjs', 'apps/web/app/ai-itrade/_host/b8-client-modules/campaign-workspace.test.mjs',
    web + 'campaign-workbench/campaign-workbench.test.mjs', web + 'campaign-review/campaign-review.test.mjs',
    'scripts/ai-itrade/b22-public-origin.test.mjs', 'scripts/test/runtime-environment.test.mjs', 'scripts/test/project-configuration.test.mjs',
    'scripts/verification/web-test-api-url-policy.test.mjs']); break;
  case 'lint': {
    const tracked = execFileSync('git', ['diff', '--name-only', 'b864da488df9103c6d5baf00625db55fe1eeaded'], { encoding: 'utf8' });
    const untracked = execFileSync('git', ['ls-files', '--others', '--exclude-standard'], { encoding: 'utf8' });
    const files = [...new Set((tracked + '\n' + untracked).split('\n').filter(path => !path.split('/').some(part => part.startsWith('._')) && /\.(?:ts|tsx|mjs|cjs)$/.test(path)))];
    assert.ok(files.length); run('pnpm', ['exec', 'eslint', ...files, '--max-warnings=0']); break;
  }
  case 'evidence': {
    const read = name => JSON.parse(readFileSync('.artifacts/itrade-test/' + name, 'utf8'));
    for (const file of ['B22-native.json', 'B22-build.json']) assert.equal(read(file).status, 'PASS', file);
    const budget = read('B22-model-accounting.json'); assert.equal(budget.status, 'PASS');
    assert.ok(budget.newModelRequests >= 1 && budget.newModelRequests <= 4);
    assert.ok(budget.cumulativeSlots <= 68 && BigInt(budget.newFeesNanos) <= 200000000n);
    assert.equal(budget.originalHistoryUnknownAndReservationsPreserved, true); break;
  }
  default: throw new Error('Unknown B22 check');
}
