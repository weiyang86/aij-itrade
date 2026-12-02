import assert from 'node:assert/strict';
import process from 'node:process';
import console from 'node:console';
import { readFileSync, readdirSync, lstatSync } from 'node:fs';
import { resolve, relative } from 'node:path';
import { createHash } from 'node:crypto';

const root = process.cwd(), manifest = JSON.parse(readFileSync('BUILD-CONTEXT.json', 'utf8'));
assert.equal(process.argv.length, 3); assert.equal(manifest.contract, 'ai-itrade.build-context/v1');
assert.match(manifest.sourceSha, /^[0-9a-f]{40}$/); assert.equal(process.argv[2], manifest.sourceSha, 'Source SHA mismatch');
assert.ok(Array.isArray(manifest.files) && manifest.files.length > 100);
const allowed = new Set(['BUILD-CONTEXT.json']);
for (const input of manifest.files) {
  assert.equal(typeof input.path, 'string'); assert.match(input.sha256, /^[0-9a-f]{64}$/);
  const path = resolve(root, input.path);
  assert.equal(relative(root, path), input.path, 'Noncanonical build input');
  assert.ok(!input.path.startsWith('/') && !input.path.split('/').some(part =>
    ['..', '.git', '.local-data', '.artifacts', 'node_modules'].includes(part) || part.startsWith('._')));
  assert.ok(!/(?:^|\/)\.env(?:$|\.)|\.(?:pem|key|p12|dump)$/.test(input.path), 'Private build input');
  assert.equal(allowed.has(input.path), false, 'Duplicate build input'); allowed.add(input.path);
  assert.equal(lstatSync(path).isFile(), true, 'Only regular build files');
  assert.equal(createHash('sha256').update(readFileSync(path)).digest('hex'), input.sha256, 'Changed build input: ' + input.path);
}
function walk(path, prefix = '') {
  for (const entry of readdirSync(path, { withFileTypes: true })) {
    assert.equal(entry.isSymbolicLink(), false, 'No context symlinks');
    const name = prefix + entry.name;
    if (entry.isDirectory()) walk(resolve(path, entry.name), name + '/');
    else assert.ok(allowed.has(name), 'Unlisted build input: ' + name);
  }
}
walk(root);
console.log(JSON.stringify({ status: 'PASS', sourceSha: manifest.sourceSha, files: manifest.files.length, noPrivateOrUnlistedInputs: true }));
