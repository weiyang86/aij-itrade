import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';

const folder = 'docs/planning/auto-ai-program-20261105/';
const artifact = '.artifacts/auto-ai-program-20261105/W26/';
const source = '6f5067fe76f650361bb977ebb9a6a3f9efd23c89';
const origin = '8ba3d30271db8862798665fd81480cc6f573e696';
const read = name => JSON.parse(readFileSync(name, 'utf8'));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const git = (...args) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 96 * 1024 * 1024 }).trim();
const deps = task => Array.isArray(task.deps) ? task.deps : JSON.parse(task.deps);
assert.equal(git('branch', '--show-current'), 'dev');
assert.equal(git('remote', 'get-url', 'origin'), 'git@github.com:weiyang86/aij-foundation.git');
assert.equal(git('rev-parse', 'origin/dev'), origin);
assert.equal(git('ls-remote', 'origin', 'refs/heads/dev'), origin + '\trefs/heads/dev');
git('merge-base', '--is-ancestor', source, 'HEAD');
assert.equal(git('show', '-s', '--format=%s', source), '接入文档章节生成面板与显式恢复');

const p = read(folder + 'program.json'), q = read('docs/planning/CODING_QUEUE.json');
const oldP = read(artifact + 'before/' + folder + 'program.json');
const oldQ = read(artifact + 'before/docs/planning/CODING_QUEUE.json');
const w = p.nextWaves.find(x => x.id === 'W26');
assert.equal(w.sourceHead, source); assert.equal(w.originDev, origin);
assert.equal(w.ownerInstruction, '按照本计划继续开发，持续用最快的方式进行开发');
assert.equal(w.scopeCardCount, 4); assert.equal(w.cards.length, 3);
assert.equal(w.budgetHours, 12); assert.equal(w.estimatedHours, 12);
assert.equal(w.governanceHours, 1.5); assert.equal(w.governanceRootHoursLimit, .90);
assert.equal(w.readOnlyPlannerHoursCarried, .60);
assert.ok(Math.abs(w.readOnlyPlanners.reduce((n, x) => n + x.hoursCarried, 0) - .60) < .00001);
assert.equal(w.cards.reduce((n, x) => n + x.hours, w.governanceHours), 12);
assert.equal(w.ownerAcceptance, 'PENDING'); assert.equal(w.automaticContinuation, true);
assert.equal(w.workerLimits.maxActiveWorkersIncludingRoot, 4);
for (const key of ['dbWriters', 'heavyBuilds', 'linuxExecutors', 'nativeGui']) assert.equal(w.workerLimits[key], 1);
assert.deepEqual(p.nextWaves.slice(0, -1), oldP.nextWaves);
assert.deepEqual(p.ownerExecutionDirectives.slice(0, -1), oldP.ownerExecutionDirectives);
assert.equal(p.ownerExecutionDirectives.at(-1).sourceQuote, w.ownerInstruction);
for (const key of ['requirements', 'phases', 'gitPolicy', 'externalGates']) assert.deepEqual(p[key], oldP[key]);
assert.deepEqual(w.externalPolicy, oldP.nextWaves.at(-1).externalPolicy);
assert.deepEqual(q.ownerAcceptanceRecords, oldQ.ownerAcceptanceRecords);
assert.deepEqual(q.taskExecutions.slice(0, oldQ.taskExecutions.length), oldQ.taskExecutions);
assert.equal(q.taskExecutions.length, oldQ.taskExecutions.length + 4);

const tasks = JSON.parse(execFileSync('/usr/local/bin/orca', ['orchestration', 'task-list', '--run', 'run_72ed314cead8', '--json'], { maxBuffer: 48 * 1024 * 1024 })).result.tasks;
const task = id => { const found = tasks.find(t => t.id === id); assert.ok(found, id); return found; };
const inputs = read(folder + 'W26/GOVERNANCE_INPUTS.json');
assert.equal(inputs.audits.length, 3); assert.equal(inputs.readOnlyAuditHours, .60);
for (const audit of w.readOnlyPlanners) {
 assert.equal(task(audit.taskId).status, 'completed'); assert.equal(audit.filesWritten, 0);
 const message = inputs.stopMessages.find(m => m.id === audit.stopReceipt); assert.ok(message);
 const payload = typeof message.payload === 'string' ? JSON.parse(message.payload) : message.payload;
 assert.equal(payload.taskId, audit.taskId); assert.equal(payload.dispatchId, audit.dispatchId);
 assert.match(message.body, /STOP ALL WRITING/);
}
for (const id of deps(task(w.governanceTaskId))) assert.equal(task(id).status, 'completed');
assert.equal(task('task_ede20a81b978').status, 'completed');
for (const card of oldP.nextWaves.at(-1).cards) {
 assert.equal(card.status, 'CODE_VERIFIED'); assert.equal(read(card.report).status, 'PASS');
 assert.equal(task(card.integrationTaskId).status, 'completed');
}

const mp = folder + 'W26/SOURCE_BOOTSTRAP.json', m = read(mp), mh = hash(readFileSync(mp));
assert.equal(m.sourceCommit, source); assert.equal(m.originDev, origin); assert.ok(m.files.length > 1000);
const tree = new Map(git('ls-tree', '-r', source).split('\n').map(line => {
 const at = line.indexOf('\t'); return [line.slice(at + 1), line.slice(0, at).split(' ')];
}));
const blobs = execFileSync('git', ['cat-file', '--batch'], { input: m.files.map(f => f.oid + '\n').join(''), stdio: ['pipe', 'pipe', 'pipe'], maxBuffer: 96 * 1024 * 1024 });
let offset = 0; const originals = new Map();
for (const file of m.files) {
 assert.ok(!originals.has(file.path)); originals.set(file.path, file);
 assert.deepEqual(tree.get(file.path), [file.mode, 'blob', file.oid]);
 assert.doesNotMatch(file.path, /(?:^|\/)(?:\._[^/]*|node_modules|uploads|dist|\.next[^/]*|\.artifacts|\.local-data)(?:\/|$)/);
 if (file.path.split('/').some(part => part.startsWith('.env'))) assert.ok(file.path.endsWith('.example'));
 const end = blobs.indexOf(10, offset), [oid, kind, size] = blobs.subarray(offset, end).toString().split(' ');
 assert.equal(oid, file.oid); assert.equal(kind, 'blob'); assert.equal(Number(size), file.bytes);
 assert.equal(hash(blobs.subarray(end + 1, end + 1 + Number(size))), file.sha256); offset = end + Number(size) + 2;
}
assert.equal(offset, blobs.length);
const paths = new Set();
for (const card of w.cards) {
 assert.ok(card.hours <= 4 && card.workerHoursLimit <= 1.25);
 assert.equal(card.model, 'inherited-default'); assert.equal(card.effort, 'inherited-default');
 assert.deepEqual(deps(task(card.candidateTaskId)), card.codeDeps);
 assert.deepEqual(deps(task(card.integrationTaskId)), card.integrationDeps);
 assert.ok(card.codeDeps.includes(w.governanceTaskId));
 assert.equal(card.bootstrapManifest.sha256, mh); assert.equal(card.bootstrapManifest.sourceCommit, source);
 for (const id of card.codeDeps.filter(id => id !== w.governanceTaskId)) assert.equal(task(id).status, 'completed');
 const row = q.taskExecutions.find(r => r.formalTaskId === card.id);
 assert.equal(row.title, card.title); assert.equal(row.integrationTaskId, card.integrationTaskId);
 assert.equal(row.candidateTaskId, card.candidateTaskId);
 const spec = readFileSync(card.spec, 'utf8');
 for (const token of [card.title, source, origin, mh, 'STOP ALL WRITING', 'Candidate not CODE_VERIFIED', 'ALLOW PATHS ONLY:']) assert.ok(spec.includes(token), token);
 for (const path of card.allowPaths) {
  assert.ok(!paths.has(path), path); paths.add(path); assert.ok(spec.includes('- ' + path + '\n'));
  assert.doesNotMatch(path, /(?:schema\.prisma|registry\.mjs|CODING_QUEUE\.json|package\.json|pnpm-lock\.yaml)$/);
  if (card.status === 'PLANNED') {
   if (originals.has(path)) assert.equal(hash(readFileSync(path)), originals.get(path).sha256, path);
   else assert.equal(existsSync(path), false, path);
  }
 }
}
assert.ok(w.cards[1].integrationDeps.includes(w.cards[0].integrationTaskId));
assert.ok(w.cards[2].integrationDeps.includes(w.cards[1].integrationTaskId));
assert.equal(hash(readFileSync(w.contract.path)), w.contract.sha256);
for (const file of read(artifact + 'protected.json')) assert.equal(hash(readFileSync(file.path)), file.sha256, file.path);
const commercial = readFileSync(folder + 'COMMERCIAL_COMPLETION_PLAN.md', 'utf8');
const requirementIds = commercial.split('\n').filter(line => line.startsWith('| ') && line.includes('REQ-'))
 .flatMap(line => [...line.split('|').at(-2).matchAll(/\b\d{3}\b/g)].map(match => Number(match[0])));
assert.deepEqual(requirementIds.sort((a, b) => a - b), Array.from({ length: 40 }, (_, i) => i + 1));
console.log(JSON.stringify({ status: 'PASS', kind: 'W26_GOVERNANCE_ONLY_NOT_PRODUCT_ACCEPTANCE', sourceBlobs: m.files.length,
 actualTasks: 7, stoppedAudits: 3, auditHoursIncluded: .60, batchHours: 12, ownPathsDisjoint: true,
 full40AndPreviousOwnerHistoryUnchanged: true, originalGenerationAndSaveOwners: true, remoteOrPaidActions: 'NOT_AUTHORIZED' }));
