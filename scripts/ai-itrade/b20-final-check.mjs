// Root-only final receipt. All writes are ignored evidence; no model, grant or business mutation.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root } from './test-config.mjs';
import { withTestDatabase } from './test-database.mjs';
assert.deepEqual(process.argv.slice(2), ['--read-only']);
const read = file => JSON.parse(readFileSync(resolve(root, '.artifacts/itrade-test', file), 'utf8'));
const sha = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
assert.equal(execFileSync('git', ['status', '--porcelain'], { encoding: 'utf8' }).trim(), '');
const runtime = read('runtime.json'); assert.equal(runtime.sourceSha, sha);
const ready = await fetch(runtime.apiUrl + '/ready').then(r => r.json()); assert.equal(ready.data.reason, 'READY');
const screenshots = read('B20-screenshots.json'); assert.equal(screenshots.status, 'PASS'); assert.equal(screenshots.sourceSha, sha);
assert.equal(screenshots.shots.length, 8); assert.ok(screenshots.shots.every(s => s.sourceSha === sha && s.visuallyReviewed));
assert.ok(screenshots.consoles.every(s => s.errorCount === 0 && !s.truncated));
const model = read('B20-model-accounting.json'); assert.equal(model.status, 'PASS');
const native = read('B20-native.json'); assert.equal(native.status, 'PASS');
const formalM = JSON.parse(readFileSync(resolve(root, '.artifacts/itrade-test/B20-M-formal-final.log'), 'utf8').trim().split('\n').at(-1));
assert.equal(formalM.status, 'PASS');
const linear = read('B20-linear-final.json'); assert.equal(linear.status, 'PASS'); assert.equal(linear.hasNextPage, false);
assert.ok(linear.cards.length === 4 && linear.cards.every(x => x.statusType === 'completed'));
const wanted = new Set(['ctx_915af0bfd4f7', 'ctx_062694edd820', 'ctx_212d2676a068', 'ctx_93d3f497e231']);
const workers = read('B20-worker-final.json').result.workers.filter(w => wanted.has(w.dispatchId));
assert.equal(workers.length, 4); assert.ok(workers.every(w => w.state === 'succeeded' && w.liveness === 'exited' && w.terminalState === 'released'));
const database = await withTestDatabase(async (_db, identity) => identity);
const smtp = JSON.parse(execFileSync(process.execPath, ['scripts/ai-itrade/test-smtp.mjs', 'status'], { encoding: 'utf8' }));
assert.equal(smtp.status, 'RUNNING'); assert.equal(smtp.port, 4777);
const commits = execFileSync('git', ['log', '--format=%H%x09%s', '447e79a77c5a81137f956e7e89059e0aa9668ce4..HEAD'], { encoding: 'utf8' }).trim().split('\n').map(line => { const [sha, title] = line.split('\t'); return { sha, title }; });
assert.equal(commits.length, 5); assert.equal(commits[0].title, 'IT-B20-M 知识索引与营销方案共享装配及真实验收');
const startedAt = '2026-12-01T14:56:15Z', deadline = '2026-12-01T20:56:15Z', hours = (Date.now() - Date.parse(startedAt)) / 3600000;
assert.ok(hours <= 6 && hours + 8 <= 18);
const result = { status: 'PASS', batch: 'B20', exitState: 'OWNER_CHECK_PENDING', startedAt, deadline, closedAt: new Date().toISOString(),
  sourceSha: sha, clean: true, branch: 'dev', runtime, ready, database, smtp, writerStops: workers, commits,
  modules: [{ name: '知识持久分块词项索引与准确来源定位', url: screenshots.nativeIndexUrl ?? native.native[3].url },
    { name: '营销有来源洞察方案与人工版本', url: native.native[0].url }],
  verification: { A: 'IT-013-A/run-Zp7cJj', B: 'IT-014-B/run-vicWpL', C: 'IT-019-A/run-M1jZv1', D: 'IT-019-B/run-jCLIfk',
    M: 'IT-004-X/' + formalM.evidenceDirectory.split('/').at(-1) },
  model, screenshots: screenshots.shots, console: screenshots.consoles, linear,
  budget: { implementationAndValidationFragments: 8, maximumFragments: 8, rootWallClockHours: hours,
    engineeringHoursConservativeUpperBound: hours + 8, maximumEngineeringHours: 18, rootReservedHours: 6,
    basis: 'Root elapsed time plus each of four Worker 2h ceilings; actual engineering is lower, waiting is not claimed as output.' },
  progress: { productEngineeringEstimate: 0.72, range: [0.70, 0.74], basis: 'Frozen scope engineering judgment after two independent complete slices; not owner acceptance or statistical confidence.',
    deduplicatedLeafDoneRate: linear.doneLeaves / linear.leaves, leafDone: linear.doneLeaves, leaves: linear.leaves, actualParentIdDedup: true },
  notImplemented: ['vector embedding and RAG index integration', 'full image marketing', 'SMS and external communications', 'full parent-card acceptance'],
  noPush: true, noDeployment: true, noNextBatch: true, ownerAcceptanceNotBackfilled: true, finalDocument: 'docs/ai-itrade/execution/BATCH-20261202-B20.md' };
writeFileSync(resolve(root, '.artifacts/itrade-test/B20-final.json'), JSON.stringify(result, null, 2), { mode: 0o600 });
console.log(JSON.stringify({ status: 'PASS', sourceSha: sha, clean: true, exitState: result.exitState, modules: result.modules,
  modelRequests: model.newModelRequests, leafDone: linear.doneLeaves, leaves: linear.leaves, wallClockHours: hours }));
