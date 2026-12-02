// Root-only, explicit single native business request. Never part of repeatable regression suites.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root, directory } from './test-config.mjs';
assert.deepEqual(process.argv.slice(2), ['--execute-once']);
const page = JSON.parse(readFileSync(resolve(directory, 'B22-native-pages.json'), 'utf8')).marketing;
assert.match(page, /^[a-f0-9-]{36}$/);
execFileSync(process.execPath, ['scripts/ai-itrade/b22-model-configuration.mjs', 'accounting'], { stdio: 'pipe' });
const budget = JSON.parse(readFileSync(resolve(root, '.artifacts/itrade-test/B22-model-accounting.json'), 'utf8'));
assert.equal(budget.status, 'PASS'); assert.equal(budget.nextRequestFits, true); assert.ok(budget.newModelRequests < 4);
const cli = args => {
  const response = JSON.parse(execFileSync('orca', [...args, '--json'], { encoding: 'utf8', timeout: 45000, maxBuffer: 5e6 }));
  assert.equal(response.ok, true, response.error?.code); return response.result;
};
const snapshot = cli(['snapshot', '--page', page, '--interactive', '--selector', '[aria-label="查看并优化营销页面"]']);
const observed = new Set([...snapshot.snapshot.matchAll(/ref=(e[0-9]+)/g)].map(match => match[1]));
const rows = Object.entries(snapshot.refs).filter(([id, value]) => observed.has(id) && value.role === 'button' && value.name === '新生成一份文案');
assert.equal(rows.length, 1); assert.ok(snapshot.url.includes('recordId=53c88b10-1c8c-4098-a25b-eb85a567e11c'));
const intent = { kind: 'original-native-saved-plan-copy', page, url: snapshot.url, beforeSlots: budget.cumulativeSlots,
  createdAt: new Date().toISOString(), requestLimit: 1, scope: 'synthetic original task/plan version only' };
const path = resolve(root, '.artifacts/itrade-test/B22-native-copy-intent.json');
writeFileSync(path, JSON.stringify(intent, null, 2), { flag: 'wx', mode: 0o600 });
cli(['focus', '--page', page, '--element', '@' + rows[0][0], '--expect-url', snapshot.url]);
const result = cli(['keypress', '--page', page, '--key', 'Enter', '--expect-url', snapshot.url]);
writeFileSync(resolve(root, '.artifacts/itrade-test/B22-native-copy-dispatch.json'), JSON.stringify({ intent, result }, null, 2), { mode: 0o600 });
console.log(JSON.stringify({ status: 'NATIVE_ACTION_DISPATCHED', beforeSlots: budget.cumulativeSlots, completion: 'MUST_VERIFY_ORIGINAL_RUN_AND_PERSISTED_RESULT' }));
