// Coordinator-only original notification lifecycle setup. No delivery/provider/identity is simulated here.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { root, paths, loadTestState, privateJson } from './test-config.mjs';
import { withTestDatabase } from './test-database.mjs';
import { adminApi } from './b8-model-configuration.mjs';
const planPath = resolve(root, '.local-data/ai-itrade/test/B8-notification-plan.json');
const fixed = (ok, code) => { if (!ok) throw new Error(code); };
async function inspect() {
  return withTestDatabase(async db => {
    const { rows: [project] } = await db.query("SELECT id FROM project_profile WHERE code='ai-itrade-test' AND status='active' AND deleted_at IS NULL");
    fixed(project, 'NOTIFICATION_PROJECT_UNAVAILABLE');
    const { rows } = await db.query("SELECT status,version FROM plugin_installation WHERE project_id=$1 AND plugin_code='aij-notification'", [project.id]);
    fixed(rows.length <= 1, 'NOTIFICATION_INSTALLATION_CONFLICT');
    return { projectId: project.id, installation: rows[0] ?? null };
  });
}
async function prepare() {
  const { owner, values } = loadTestState(), state = await inspect();
  fixed(!state.installation || state.installation.status === 'enabled', 'EXISTING_NOTIFICATION_STATE_BLOCKED');
  const previous = existsSync(planPath) ? JSON.parse(readFileSync(planPath, 'utf8')) : undefined;
  if (previous) fixed(previous.instanceId === owner.instanceId && previous.projectId === state.projectId, 'NOTIFICATION_PLAN_OWNER_CHANGED');
  else privateJson(planPath, { instanceId: owner.instanceId, ...state, preparedAt: new Date().toISOString() });
  const patch = { ENABLED_PLUGINS: [...new Set([...values.ENABLED_PLUGINS.split(',').filter(Boolean), 'aij-notification'])].join(','),
    AI_ITRADE_IN_APP_TASK_NOTICES_ENABLED: 'true' };
  const changedKeys = Object.keys(patch).filter(k => values[k] !== patch[k]);
  const after = readFileSync(paths.env, 'utf8').trimEnd() + '\n' + changedKeys.map(k => k + "='" + patch[k] + "'").join('\n') + '\n';
  const parsed = parseEnv(after);
  for (const k of ['TEST_DATABASE_URL', 'DATABASE_URL', 'JWT_SECRET', 'CLIENT_JWT_SECRET', 'COOKIE_PREFIX', 'WEB_PORT', 'API_PORT',
    'LOCAL_STORAGE_ROOT', 'CLIENT_AUTH_NOTIFICATION_ADAPTER', 'AI_CENTER_MAX_REQUESTS', 'AI_CENTER_PRIVATE_AGENT_CODES', 'AI_CENTER_PRIVATE_SNAPSHOT_HASHES'])
    fixed(parsed[k] === values[k], 'NOTIFICATION_UNRELATED_CONFIGURATION_CHANGED');
  if (changedKeys.length) writeFileSync(paths.env, after, { mode: 0o600 });
  loadTestState(); return { status: 'B8_NOTIFICATION_RUNTIME_PREPARED', projectId: state.projectId, changedKeys, restartRequired: changedKeys.length > 0 };
}
async function publish() {
  const { owner, values } = loadTestState(), p = JSON.parse(readFileSync(planPath, 'utf8'));
  fixed(p.instanceId === owner.instanceId && values.ENABLED_PLUGINS.split(',').includes('aij-notification') &&
    values.AI_ITRADE_IN_APP_TASK_NOTICES_ENABLED === 'true', 'NOTIFICATION_RUNTIME_NOT_PREPARED');
  await inspect(); const api = await adminApi();
  const current = await api('/admin/plugins');
  let installation = current.installations.find(row => row.pluginCode === 'aij-notification');
  if (!installation) {
    fixed(p.installation === null, 'NOTIFICATION_PRIOR_INSTALLATION_MISSING');
    await api('/admin/plugins/aij-notification/install', 'POST', { version: '0.1.0' });
    installation = { status: 'installed' };
  }
  if (installation.status === 'installed') {
    fixed(p.installation === null, 'NOTIFICATION_EXISTING_INSTALLATION_NOT_OWNED');
    await api('/admin/plugins/aij-notification/enable', 'POST');
  } else fixed(installation.status === 'enabled', 'NOTIFICATION_DISABLED_NOT_RESTORED');
  const verified = await api('/admin/plugins');
  fixed(verified.installations.some(row => row.pluginCode === 'aij-notification' && row.status === 'enabled'), 'NOTIFICATION_READBACK_FAILED');
  const state = await inspect(); fixed(state.projectId === p.projectId && state.installation?.status === 'enabled', 'NOTIFICATION_PROJECT_MISMATCH');
  const result = { status: 'B8_NOTIFICATION_METADATA_READY', projectId: p.projectId, pluginCode: 'aij-notification', originalRuntimeJobOwner: true,
    newExternalChannels: false, modelRequests: 0, observedAt: new Date().toISOString() };
  writeFileSync(resolve(root, '.artifacts/itrade-test/B8-notification-configuration.json'), JSON.stringify(result, null, 2) + '\n', { mode: 0o600 });
  return result;
}
try {
  assert.equal(process.argv.length, 3); const action = process.argv[2]; fixed(['prepare', 'publish'].includes(action), 'NOTIFICATION_CONFIGURATION_USAGE');
  console.log(JSON.stringify(action === 'prepare' ? await prepare() : await publish()));
} catch (error) { console.error(JSON.stringify({ status: 'REJECTED', reason: error.code ?? error.message?.split('\n')[0] ?? 'NOTIFICATION_CONFIGURATION_FAILED' })); process.exitCode = 1; }
