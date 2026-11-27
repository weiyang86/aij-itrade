import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, lstatSync } from 'node:fs';
import { resolve, relative } from 'node:path';
import { Script } from 'node:vm';

const root = process.cwd();
const read = p => readFileSync(resolve(root, p), 'utf8');
const manifest = JSON.parse(read('docs/ai-itrade/baseline/manifest.json'));
assert.equal(manifest.workspace.repoId, '440b3301-71fb-42cf-a741-5b151f50a11b');
for (const item of [...manifest.artifacts, ...manifest.derivedArtifacts]) {
  assert.ok(!relative(root, resolve(root, item.path)).startsWith('..'));
  assert.ok(lstatSync(item.path).isFile() && !lstatSync(item.path).isSymbolicLink());
  const bytes = readFileSync(item.path);
  if (item.sha256) assert.equal(createHash('sha256').update(bytes).digest('hex'), item.sha256, item.path);
  if (item.bytes) assert.equal(bytes.length, item.bytes, item.path);
}
const source = read('docs/ai-itrade/baseline/appendix-1-scope.md');
const acceptance = read('docs/ai-itrade/baseline/appendix-2-acceptance.md');
const mapping = read(manifest.coverage.mapPath);
const tableIds = text => [...text.matchAll(/^\| ((?:B|PLT|AI|KB|MKT|TRD|ANA|COM|DEP|DOC|D|AT)-\d{2}) \|/gm)].map(m => m[1]);
const groups = manifest.coverage.groups;
assert.deepEqual(tableIds(source), [...groups.boundaries, ...groups.functionalRequirements]);
assert.deepEqual(tableIds(acceptance), [...groups.deliverables, ...groups.acceptanceCases]);
const expected = Object.values(groups).flat().sort();
const found = [...mapping.matchAll(/^\| (SCOPE-RULE|(?:B|PLT|AI|KB|MKT|TRD|ANA|COM|DEP|DOC|EX|D|SRC|PROC|AT|GOV)-\d{2}) \|/gm)].map(m => m[1]).sort();
assert.equal(new Set(expected).size, 70);
assert.deepEqual(found, expected);
for (const id of groups.functionalRequirements) {
  const row = mapping.split('\n').find(line => line.startsWith('| ' + id + ' |'));
  assert.match(row, /AT-\d{2}/); assert.match(row, /D-\d{2}/);
}
const client = read('docs/ai-itrade/baseline/AI-iTrade-Brain.html');
const admin = read('docs/ai-itrade/baseline/AIJ-Foundation-AI-iTrade-Admin.html');
const inventory = manifest.prototypeInventory;
const pages = client.split('const pages = {')[1].split('};')[0];
assert.deepEqual([...pages.matchAll(/^ {2}(\w+): \w+,?/gm)].map(m => m[1]), inventory.client.pages.map(p => p.key));
const sections = admin.split('  const sections = [')[1].split('  ];')[0];
assert.deepEqual([...sections.matchAll(/\['([^']+)', '([^']+)'\]/g)].map(m => ({ key: m[1], title: m[2] })), inventory.admin.tradeSections);
for (const p of inventory.admin.navigationCatalog) assert.ok(mapping.includes('| ' + p.key + ' | ' + p.title + ' | `' + p.path + '` |'));
for (const p of inventory.downstreamComponentInputs ?? manifest.downstreamComponentInputs) assert.ok(mapping.includes(p.issue));
let count = 0;
for (const html of [client, admin]) for (const block of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)) {
  new Script(block[1]); count++;
}
assert.equal(count, 4);
console.log(JSON.stringify({ status: 'PASS', baselineId: manifest.baselineId, originalHashes: 4, traceRows: expected.length, clientPages: inventory.client.pages.length, adminCatalog: inventory.admin.navigationCatalog.length, scriptBlocks: count, functionalAcceptance: 'NOT_RUN' }));
