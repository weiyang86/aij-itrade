// Coordinator-only isolated-test entry rollout, after real business and formal code acceptance.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { isDeepStrictEqual, parseEnv } from 'node:util';
import { root, paths, loadTestState } from './test-config.mjs';
import { withTestDatabase } from './test-database.mjs';
assert.deepEqual(process.argv.slice(2), ['prepare']);
try {
  execFileSync(process.execPath, ['scripts/verification/itrade/b12-evidence.mjs', 'business'], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });
  const result = await withTestDatabase(async () => {
    const { values } = loadTestState(), before = readFileSync(paths.env, 'utf8');
    assert.ok(isDeepStrictEqual(parseEnv(before), values));
    const key = 'AI_ITRADE_MARKETING_COLLABORATION_ENABLED';
    assert.ok(values[key] === undefined || values[key] === 'false' || values[key] === 'true');
    const parsed = { ...values, [key]: 'true' };
    const after = before.split(/\r?\n/).filter(line => !/^\s*(?:export\s+)?AI_ITRADE_MARKETING_COLLABORATION_ENABLED\s*=/.test(line)).join('\n').trimEnd()
      + '\n' + key + '=true\n';
    assert.ok(isDeepStrictEqual(parseEnv(after), parsed), 'Unrelated private configuration changed');
    const changed = values[key] !== 'true';
    if (changed) writeFileSync(paths.env, after, { mode: 0o600 });
    loadTestState();
    return { status: 'PASS', key, enabled: true, changed, databaseWrites: 0, permissionGrants: 0, modelRequests: 0,
      authority: 'Original Gate and explicit operate AND assign remain mandatory', restartRequired: changed };
  });
  writeFileSync(resolve(root, '.artifacts/itrade-test/B12-collaboration-rollout.json'), JSON.stringify(result, null, 2) + '\n', { mode: 0o600 });
  console.log(JSON.stringify(result));
} catch { console.error(JSON.stringify({ status: 'FAIL', check: 'B12 isolated-test rollout', modelRequests: 0 })); process.exitCode = 1; }
