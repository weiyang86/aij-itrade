import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
const run = (bin, args, env = process.env) => execFileSync(bin, args, { stdio: 'inherit', env });
const read = name => JSON.parse(readFileSync('.artifacts/itrade-test/' + name, 'utf8'));
switch (process.argv[2]) {
  case 'knowledge': {
    const sample = '.artifacts/itrade-test/B23-producer-samples.json';
    assert.equal(JSON.parse(readFileSync(sample, 'utf8')).serverProduced, true);
    const base = 'apps/web/app/ai-itrade/_components/knowledge-portal/';
    run(process.execPath, ['--experimental-strip-types', '--test', ...readdirSync(base).filter(f => !f.startsWith('._') && f.endsWith('.test.mjs')).map(f => base + f)], { ...process.env, B23_PRODUCER_SAMPLE: sample }); break;
  }
  case 'lint': {
    const changed = execFileSync('git', ['diff', '--name-only', '844e37664f6b07e97098935a62abb9c4f9120227'], { encoding: 'utf8' });
    const untracked = execFileSync('git', ['ls-files', '--others', '--exclude-standard'], { encoding: 'utf8' });
    const files = [...new Set((changed + '\n' + untracked).split('\n').filter(f => /\.(?:ts|tsx|mjs|cjs)$/.test(f) && !f.split('/').some(p => p.startsWith('._'))))];
    assert.ok(files.length); run('pnpm', ['exec', 'eslint', ...files, '--max-warnings=0']); break;
  }
  case 'evidence': {
    for (const name of ['B23-native.json', 'B23-http.json', 'B23-build.json', 'B23-model-accounting.json']) assert.equal(read(name).status, 'PASS', name);
    const budget = read('B23-model-accounting.json'); assert.ok(budget.newModelRequests <= 2); assert.ok(budget.cumulativeSlots <= 68);
    assert.ok(BigInt(budget.newFeesNanos) <= 50000000n); assert.equal(budget.originalHistoryUnknownAndReservationsPreserved, true); break;
  }
  default: throw Error('Unknown B23 check');
}
