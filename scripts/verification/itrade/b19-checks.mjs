import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
const api = 'apps/api/src/plugins/ai-itrade/catalog-corrections';
const web = 'apps/web/app/ai-itrade/_components/catalog-corrections';
const root = process.cwd();
function run(program, args) { execFileSync(program, args, { cwd: root, stdio: 'inherit' }); }
function tests(dir, suffix) { return readdirSync(dir).filter(f => !f.startsWith('._') && f.endsWith(suffix)).map(f => dir + '/' + f); }
switch (process.argv[2]) {
  case 'candidate': {
    const server = tests(api, '.test.ts'), client = tests(web, '.test.mjs');
    assert.ok(server.length && client.length, 'Both actual API and producer/consumer tests required');
    run('pnpm', ['--filter', '@aij/api', 'exec', 'node', '--test', '-r', 'ts-node/register', ...server.map(p => p.slice('apps/api/'.length))]);
    run(process.execPath, ['--test', ...client]);
    break;
  }
  case 'tools': {
    const files = readdirSync('scripts/ai-itrade').filter(f => f.startsWith('b19-correction-') && f.endsWith('.mjs'));
    assert.ok(files.length, 'Q tool deliverable required');
    for (const file of files) run(process.execPath, ['--check', 'scripts/ai-itrade/' + file]);
    const checks = files.filter(f => f.endsWith('.test.mjs'));
    if (checks.length) run(process.execPath, ['--test', ...checks.map(f => 'scripts/ai-itrade/' + f)]);
    run(process.execPath, ['scripts/ai-itrade/b19-correction-contract.mjs']);
    break;
  }
  case 'lint': {
    const tracked = execFileSync('git', ['diff', '--name-only', 'a05226ec61df6af56022a08a4881e4d2081acd2a'], { encoding: 'utf8' });
    const untracked = execFileSync('git', ['ls-files', '--others', '--exclude-standard'], { encoding: 'utf8' });
    const files = [...new Set((tracked + '\n' + untracked).split('\n').filter(f => /\.(?:mjs|ts|tsx)$/.test(f)))];
    assert.ok(files.length); run('pnpm', ['exec', 'eslint', ...files, '--max-warnings=0']);
    break;
  }
  case 'evidence': {
    const read = f => JSON.parse(readFileSync(resolve(root, '.artifacts/itrade-test/' + f), 'utf8'));
    const http = read('B19-corrections-http.json'), native = read('B19-native.json'), model = read('B19-model-accounting.json');
    assert.equal(http.status, 'PASS'); assert.ok(http.requests.length > 0 && http.requests.every(r => r.pass));
    assert.ok(http.checks.length && http.checks.every(c => c.status === 'PASS'));
    assert.equal(native.status, 'PASS'); assert.equal(native.realUi, true); assert.equal(native.refresh, true); assert.equal(native.relogin, true);
    assert.equal(model.status, 'PASS'); assert.equal(model.newModelRequests, 0); assert.equal(model.newRuns, 0);
    assert.equal(model.originalHistoryUnknownAndReservationsPreserved, true);
    console.log(JSON.stringify({ status: 'PASS', evidence: 'REAL_HTTP_AND_NATIVE_UI', finalCleanHeadScreenshots: 'SEPARATE_REQUIRED' }));
    break;
  }
  default: throw new Error('Unknown B19 targeted check');
}
