import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const folder = 'docs/planning/auto-ai-program-20261105/W27/';
const read = path => JSON.parse(readFileSync(path, 'utf8')), hash = bytes => createHash('sha256').update(bytes).digest('hex');
const git = (...args) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const source = read(folder + 'AF-239-ROOT_SOURCES.json'), handoff = read(folder + 'HANDOFF.json');
assert.equal(process.cwd(), '/Volumes/Lexar/日常工作/2026/aij底座/aij-foundation');
assert.equal(git('branch', '--show-current'), 'dev'); assert.equal(git('rev-parse', 'HEAD'), source.parentCommit);
assert.equal(source.parentCommit, '2fdbb41752f918d5e3d88d808534538d43b0abc4');
assert.equal(git('show', '-s', '--format=%s', source.parentCommit), '登记文档未知锁修正与闭环验收批次');
assert.equal(git('remote', 'get-url', 'origin'), 'git@github.com:weiyang86/aij-foundation.git');
assert.equal(git('diff', '--cached', '--name-only'), '');
assert.equal(hash(readFileSync(folder + 'HANDOFF.json')), source.handoffSha256);
assert.equal(handoff.sourceStatus, 'FAILED_NOT_CODE_VERIFIED');
assert.equal(read(handoff.originalFailedFormalReport).status, 'FAIL');
for (const f of [...source.files, ...source.dependencyFiles]) assert.equal(hash(readFileSync(f.path)), f.sha256, f.path);
assert.ok(handoff.files.every(f => source.files.some(own => own.path === f.path)));
for (const f of source.admissions) {
  const text = readFileSync(f.path, 'utf8'); assert.equal(hash(text), f.sha256, f.path);
  assert.equal(text.split('AF-237').length - 1, f.literalCount, f.path);
}
for (const f of read('.artifacts/auto-ai-program-20261105/W27/protected.json')) assert.equal(hash(readFileSync(f.path)), f.sha256, f.path);
assert.deepEqual(git('diff', '--name-only', source.parentCommit, '--', 'apps/web').split('\n').sort(), [...source.trackedWebFixPaths].sort());
assert.equal(git('diff', '--name-only', source.parentCommit, '--', 'apps/api', 'packages', 'package.json', 'pnpm-lock.yaml'), '');
const tasks = JSON.parse(execFileSync('/usr/local/bin/orca', ['orchestration', 'task-list', '--run', 'run_72ed314cead8', '--json'], { maxBuffer: 64 * 1024 * 1024 })).result.tasks;
for (const id of source.completedDependencies) assert.equal(tasks.find(t => t.id === id)?.status, 'completed', id);
const inbox = read('.artifacts/auto-ai-program-20261105/W27/readonly-audit-inbox.json');
const message = inbox.result.messages.find(m => m.id === 'msg_61009fecbc11'); assert.ok(message);
assert.match(message.body, /STOP ALL WRITING/);
const payload = typeof message.payload === 'string' ? JSON.parse(message.payload) : message.payload;
assert.equal(payload.taskId, 'task_75e9d6781a97'); assert.equal(payload.dispatchId, 'ctx_25ad5b7c50f8'); assert.equal(payload.outcome, 'succeeded');
const api = read(source.originalApiRegressionReceipt); assert.equal(api.status, 'PASS'); assert.equal(api.actualGroups, 3); assert.equal(api.allOwnedResourcesClosed, true);
for (const f of read(source.originalApiRegressionReceipt.replace(/receipt\.json$/, 'inputs.json'))) assert.equal(hash(readFileSync(f.path)), f.sha256, f.path);
const cards = read(folder + 'CARDS.json').cards;
assert.equal(cards[0].id, 'AF-239'); assert.equal(cards[0].writer, 'root'); assert.equal(cards[0].hours, 3.5);
assert.ok(source.files.every(f => cards[0].allowPaths.includes(f.path)));
console.log(JSON.stringify({ task: 'AF-239', status: 'PASS', explicitFailedWipTransfer: true, stoppedReadonlyAudit: true,
  currentOriginalApiGroups: 3, originalApiSchemaSdkUnchanged: true, existingExactFixtureAliasesOnly: true,
  privateDraftOrParentCache: false, ownerAcceptance: 'PENDING' }));
