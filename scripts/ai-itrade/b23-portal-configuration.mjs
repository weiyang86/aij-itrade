// Root-only, guarded isolated test feature rollout. Never changes identity/grants.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { isDeepStrictEqual, parseEnv } from 'node:util';
import { loadTestState, paths } from './test-config.mjs';
import { withTestDatabase } from './test-database.mjs';
assert.deepEqual(process.argv.slice(2), ['--enable']);
await withTestDatabase(async () => {});
const { values } = loadTestState(), before = readFileSync(paths.env, 'utf8');
assert.ok(isDeepStrictEqual(parseEnv(before), values));
const key = 'AI_ITRADE_PORTAL_WORKSPACES_ENABLED';
assert.ok(values[key] === undefined || values[key] === 'false' || values[key] === 'true');
const after = before.split(/\r?\n/).filter(line => !/^\s*(?:export\s+)?AI_ITRADE_PORTAL_WORKSPACES_ENABLED\s*=/.test(line)).join('\n').trimEnd() + '\n' + key + '=true\n';
const unrelated = input => Object.fromEntries(Object.entries(input).filter(([name]) => name !== key));
assert.ok(isDeepStrictEqual(unrelated(values), unrelated(parseEnv(after))));
writeFileSync(paths.env, after, {mode:0o600});loadTestState();
console.log(JSON.stringify({status:'PASS',feature:key,enabled:true,unrelatedPrivateValuesPreserved:true,permissionWrites:0,modelRequests:0,restartRequired:true}));
