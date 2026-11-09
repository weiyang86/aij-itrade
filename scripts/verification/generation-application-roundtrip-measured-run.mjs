// Root-only long real execution. The formal runner's15min per-command ceiling
// remains intact; its gates verify this exact completed source/build/run chain.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
assert.deepEqual(process.argv.slice(2), ['--root-af237']); assert.equal(process.env.AIJ_VERIFY_WRITER, 'AF-237');
assert.equal(process.cwd(), '/Volumes/Lexar/日常工作/2026/aij底座/aij-foundation');
const parent = '.artifacts/auto-ai-program-20261105/W26', artifact = mkdtempSync(join(parent, 'AF237-measured-'));
const manifestPath = 'docs/planning/auto-ai-program-20261105/W26/AF-237-ROOT_SOURCES.json';
const hash = bytes => createHash('sha256').update(bytes).digest('hex'), sourceBytes = readFileSync(manifestPath), source = JSON.parse(sourceBytes);
const inputs = [...source.files, ...source.dependencyFiles].map(f => ({ path: f.path, sha256: hash(readFileSync(f.path)) }));
const startedAt = new Date().toISOString(); writeFileSync(join(artifact, 'inputs.json'), JSON.stringify(inputs, null, 2));
function run(name, command, args, timeout) {
  const result = spawnSync(command, args, { env: process.env, encoding: 'utf8', timeout, maxBuffer: 8 * 1024 * 1024 });
  writeFileSync(join(artifact, name + '.log'), (result.stdout ?? '') + '\n' + (result.stderr ?? ''));
  writeFileSync(join(artifact, name + '.json'), JSON.stringify({ command, args, exitCode: result.status, signal: result.signal, pid: result.pid, finishedAt: new Date().toISOString() }, null, 2));
  assert.equal(result.status, 0, 'AF237_MEASURED_' + name + '_FAILED: ' + artifact); return result.stdout;
}
run('source-prerequisite', process.execPath, ['scripts/verification/document-generation-application-roundtrip-prerequisite.mjs'], 60000);
// Reuse the original registered exact test target assertion before any effects.
const prior = JSON.parse(readFileSync('.artifacts/verification/AF-235/run-X61f4z/report.json', 'utf8'));
const target = prior.prerequisites.find(p => p.id === 'test-database-target').command;
run('database-target', target[0], target.slice(1), 60000);
run('production-build', process.execPath, ['scripts/verification/web-build-isolated.mjs', 'AF-237'], 600000);
const buildId = readFileSync('apps/web/.next-af237/BUILD_ID', 'utf8').trim();
const actualOutput = run('actual-six-groups', process.execPath, ['scripts/verification/client-document-generation-application-roundtrip-acceptance.mjs', '--root-af237'], 3750000);
const result = actualOutput.trim().split('\n').map(line => { try { return JSON.parse(line); } catch { return null; } }).findLast(x => x?.task === 'AF-237' && x?.status === 'PASS'); assert.ok(result);
for (const f of inputs) assert.equal(hash(readFileSync(f.path)), f.sha256, f.path); assert.equal(hash(readFileSync(manifestPath)), hash(sourceBytes));
const receipt = { task: 'AF-237', status: 'PASS', measuredArtifact: artifact, actualArtifact: result.artifact, buildId,
  sourceManifestSha256: hash(sourceBytes), startedAt, finishedAt: new Date().toISOString(), ownerAcceptance: 'PENDING' };
writeFileSync(join(artifact, 'receipt.json'), JSON.stringify(receipt, null, 2));
writeFileSync(join(parent, 'AF237-selected-actual-proof.json'), JSON.stringify(receipt, null, 2)); console.log(JSON.stringify(receipt));
