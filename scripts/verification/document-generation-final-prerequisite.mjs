import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const prefix = 'docs/planning/auto-ai-program-20261105/W27/';
const read = p => JSON.parse(readFileSync(p, 'utf8')), hash = b => createHash('sha256').update(b).digest('hex');
const git = (...args) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 }).trim();
const source = read(prefix + 'AF-240-ROOT_SOURCES.json'), parent = read(source.parentManifest);
assert.equal(source.task, 'AF-240'); assert.equal(parent.task, 'AF-239');
assert.equal(process.cwd(), '/Volumes/Lexar/日常工作/2026/aij底座/aij-foundation');
assert.equal(git('branch', '--show-current'), 'dev'); assert.equal(git('rev-parse', 'HEAD'), source.parentCommit);
assert.equal(source.parentCommit, 'fc43fbcec3b9b36467a31f11abae1c7d249f693b');
assert.equal(git('show', '-s', '--format=%s', source.parentCommit), '修复文档未知保存锁的页内生命周期与旧回调隔离');
assert.equal(git('remote', 'get-url', 'origin'), 'git@github.com:weiyang86/aij-foundation.git');
assert.equal(git('diff', '--cached', '--name-only'), '');
assert.equal(git('diff', '--name-only', '--', 'apps', 'packages'), '');
assert.equal(git('ls-files', '--others', '--exclude-standard', '--', 'apps', 'packages'), '');
assert.equal(hash(readFileSync(source.parentManifest)), source.parentManifestSha256);
assert.deepEqual(source.files.map(f => f.path).sort(), ['scripts/verification/document-generation-final-prerequisite.mjs', 'scripts/verification/document-generation-final-proof.mjs']);
const expected = [...parent.files, ...parent.dependencyFiles, ...source.files,
  { path: source.parentManifest }, { path: source.legacyManifest }].map(f => f.path).sort();
assert.deepEqual([...source.files, ...source.dependencyFiles].map(f => f.path).sort(), expected);
assert.equal(new Set(expected).size, expected.length);
for (const f of [...source.files, ...source.dependencyFiles]) assert.equal(hash(readFileSync(f.path)), f.sha256, f.path);
for (const f of parent.files) assert.equal(hash(execFileSync('git', ['show', source.parentCommit + ':' + f.path], { stdio: ['ignore', 'pipe', 'pipe'] })), f.sha256, f.path);
assert.equal(hash(execFileSync('git', ['show', source.parentCommit + ':' + source.legacyManifest], { stdio: ['ignore', 'pipe', 'pipe'] })), hash(readFileSync(source.legacyManifest)));
for (const f of read('.artifacts/auto-ai-program-20261105/W27/protected.json')) assert.equal(hash(readFileSync(f.path)), f.sha256, f.path);
const report = read(source.parentReport); assert.equal(report.taskId, 'AF-239'); assert.equal(report.status, 'PASS');
assert.equal(report.prerequisites.length, 2); assert.equal(report.steps.length, 9);
assert.ok([...report.prerequisites, ...report.steps].every(s => s.effectiveExitCode === 0));
const counts = report.steps.filter(s => s.tests).map(s => s.tests);
assert.equal(counts.reduce((n, t) => n + t.passed, 0), 700); assert.ok(counts.every(t => t.failed === 0 && t.skipped === 0));
const native = read(source.parentNativeReceipt); assert.equal(native.status, 'PASS');
assert.equal(native.targetedNativeUnknownCases, 3); assert.equal(native.originalReadAndExplicitAckNoReplay, true); assert.equal(native.ownedResourcesClosed, true);
assert.equal(native.sourceManifestSha256, source.parentManifestSha256);
const api = read(parent.originalApiRegressionReceipt); assert.equal(api.status, 'PASS'); assert.equal(api.actualGroups, 3); assert.equal(api.allOwnedResourcesClosed, true);
for (const f of read(parent.originalApiRegressionReceipt.replace(/receipt\.json$/, 'inputs.json'))) assert.equal(hash(readFileSync(f.path)), f.sha256, f.path);
const tasks = JSON.parse(execFileSync('/usr/local/bin/orca', ['orchestration', 'task-list', '--run', 'run_72ed314cead8', '--json'], { maxBuffer: 64 * 1024 * 1024 })).result.tasks;
assert.equal(tasks.find(t => t.id === 'task_b008084a7735')?.status, 'completed');
assert.equal(tasks.find(t => t.id === 'task_f9c9cc156ceb')?.status, 'blocked');
const cards = read(prefix + 'CARDS.json').cards;
assert.equal(cards[0].status, 'CODE_VERIFIED'); assert.equal(cards[0].report, source.parentReport);
assert.equal(cards[1].id, 'AF-240'); assert.equal(cards[1].writer, 'root'); assert.equal(cards[1].hours, 4);
assert.ok(cards[1].codeDeps.includes('task_b008084a7735'));
assert.equal(read('.artifacts/verification/AF-237/run-VsxdYN/report.json').status, 'FAIL');
console.log(JSON.stringify({ task: 'AF-240', status: 'PASS', actualCommittedI239: source.parentCommit,
  exactFinalInputs: expected.length, currentOriginalApiGroups: 3, actualParentNativeCases: 3,
  oldFailurePreserved: true, noProductionDiff: true, ownerAcceptance: 'PENDING' }));
