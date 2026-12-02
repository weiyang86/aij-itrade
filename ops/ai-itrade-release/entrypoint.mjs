import assert from 'node:assert/strict';
import process from 'node:process';
import console from 'node:console';
import { URL } from 'node:url';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import environment from '../../scripts/runtime-environment.cjs';

const values = environment.readApplicationEnvironment();
const runtime = environment.resolveRuntimeEnvironment(values);
environment.assertRuntimeCapabilities(runtime);
assert.equal(runtime.projectId, 'ai-itrade'); assert.equal(runtime.environment, 'production');
assert.equal(runtime.profile, 'project'); assert.ok(runtime.publicOrigin);
for (const capability of ['auth', 'clientAuth', 'database', 'storage']) assert.equal(runtime.capabilities[capability], true, capability + ' must be configured');
assert.equal(runtime.webPort, 4775); assert.equal(runtime.apiPort, 4776);
assert.ok(runtime.enabledPlugins.includes('ai-itrade'));
const release = JSON.parse(readFileSync(new URL('../../RELEASE.json', import.meta.url), 'utf8'));
assert.match(release.sourceSha, /^[0-9a-f]{40}$/);
const action = process.argv[2];
assert.ok(['api', 'web', 'preflight'].includes(action), 'Use api, web or preflight');
// Safe identity only: no environment, connection string, headers or model configuration.
console.log(JSON.stringify({ status: 'CONFIGURATION_VALID', sourceSha: release.sourceSha,
  projectId: runtime.projectId, environment: runtime.environment, publicOrigin: runtime.publicOrigin,
  database: runtime.databaseTarget.database, internalListeners: [runtime.webPort, runtime.apiPort] }));
if (action !== 'preflight') {
  const child = spawn(process.execPath, ['scripts/run-app.mjs', action, 'start'], { stdio: 'inherit', env: values });
  for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, () => child.kill(signal));
  child.once('exit', (code, signal) => { process.exitCode = code ?? (signal ? 1 : 0); });
  child.once('error', () => { console.error('Application launch failed'); process.exitCode = 1; });
}
