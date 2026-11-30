// Root-controlled isolated-test navigation. Backend grants remain authoritative.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseEnv, isDeepStrictEqual } from 'node:util';
import { loadTestState, paths, root } from './test-config.mjs';
import { withTestDatabase } from './test-database.mjs';
const [action, option] = process.argv.slice(2);
assert.ok(['plan', 'enable'].includes(action)); assert.ok(option === undefined || option === '--preferences'); assert.equal(process.argv.length, option ? 4 : 3);
const keys = ['AI_ITRADE_INDUSTRY_CATALOG_ENABLED', ...(option ? ['AI_ITRADE_PERSONAL_PREFERENCES_ENABLED'] : [])];
const proofs = ['B15-A-http.json', ...(option ? ['B15-C-http.json', 'B15-D-http.json'] : [])];
try {
  for (const file of proofs) assert.equal(JSON.parse(readFileSync(resolve(root, '.artifacts/itrade-test', file), 'utf8')).status, 'PASS');
  const { values } = loadTestState();
  const result = await withTestDatabase(async (db, identity) => {
    const { rows: [project] } = await db.query("SELECT id FROM project_profile WHERE code='ai-itrade-test' AND environment='test' AND status='active' AND deleted_at IS NULL"); assert.ok(project);
    assert.equal((await db.query("SELECT id FROM ai_agent_run WHERE project_id=$1 AND status IN ('queued','running')", [project.id])).rowCount, 0);
    const before = readFileSync(paths.env, 'utf8'); assert.ok(isDeepStrictEqual(parseEnv(before), values), 'Private config changed concurrently');
    const after = before.split(/\r?\n/).filter(line => !keys.some(key => new RegExp('^\\s*(?:export\\s+)?' + key + '\\s*=').test(line))).join('\n').trimEnd()
      + '\n' + keys.map(key => key + '=true').join('\n') + '\n';
    const parsed = parseEnv(after), other = object => Object.fromEntries(Object.entries(object).filter(([key]) => !keys.includes(key)));
    assert.ok(isDeepStrictEqual(other(values), other(parsed)), 'Unrelated test configuration changed');
    const restartRequired = keys.some(key => values[key] !== 'true');
    if (action === 'enable' && restartRequired) writeFileSync(paths.env, after, { mode: 0o600 });
    loadTestState(); return { status: 'PASS', action, identity, flags: keys, proofs, restartRequired, credentialsReported: false, unrelatedConfigurationPreserved: true };
  });
  console.log(JSON.stringify(result));
} catch (error) { console.error(JSON.stringify({ status: 'REJECTED', reason: error.code ?? error.message?.split('\n')[0] })); process.exitCode = 1; }
