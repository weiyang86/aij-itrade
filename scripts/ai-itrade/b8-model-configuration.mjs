// Coordinator-only bounded catalog/configuration. This tool never submits a model inference.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual, parseEnv } from 'node:util';
import { root, paths, loadTestState, privateJson } from './test-config.mjs';
import { withTestDatabase } from './test-database.mjs';
import { readSyntheticCredentials } from './test-seed.mjs';

const require = createRequire(resolve(root, 'apps/api/package.json'));
require('ts-node').register({ project: resolve(root, 'apps/api/tsconfig.json'), transpileOnly: true });
const { TRADE_AGENT_CODE, TRADE_PROMPT_VERSION, TRADE_INPUT_FIELDS, TRADE_INSTRUCTIONS } = require(resolve(root, 'apps/api/src/plugins/ai-itrade/model-execution/trade-model.service.ts'));
const { privateAiSnapshotDigest } = require(resolve(root, 'apps/api/src/plugins/aij-ai/ai-center-private-agents.ts'));
const { AiCenterHttpTransport } = require(resolve(root, 'apps/api/src/plugins/aij-ai/ai-center-provider.ts'));
const startedAt = '2026-11-28T12:16:28Z', addedRequests = 24;
const planPath = resolve(root, '.local-data/ai-itrade/test/B8-model-plan.json');
const evidencePath = resolve(root, '.artifacts/itrade-test/B8-model-configuration.json');
const priceSource = 'https://api-docs.deepseek.com/zh-cn/quick_start/pricing/';
const fixed = (ok, code) => { if (!ok) throw new Error(code); };
function key() {
  const source = parseEnv(readFileSync(resolve(root, '.env.local'), 'utf8'));
  fixed(typeof source.AI_API_KEY === 'string' && /^[A-Za-z0-9_-]{16,2048}$/.test(source.AI_API_KEY), 'MODEL_CREDENTIAL_INVALID');
  const url = new URL(source.AI_BASE_URL);
  fixed(url.protocol === 'https:' && url.hostname === 'api.deepseek.com' && !url.port && !url.username && !url.password &&
    !url.search && !url.hash && ['', '/', '/v1', '/v1/'].includes(url.pathname), 'MODEL_ENDPOINT_CHANGED');
  fixed(['deepseek-flash', 'deepseek-v4-flash'].includes(source.AI_MODEL), 'MODEL_SELECTION_CHANGED');
  return source.AI_API_KEY;
}
export async function adminApi() {
  const credentials = readSyntheticCredentials();
  const request = (path, method = 'GET', token, body) => withTestDatabase(async (_db, _identity, values) => {
    const response = await fetch(values.NEXT_PUBLIC_API_URL + path, { method, redirect: 'error', signal: AbortSignal.timeout(20000),
      headers: { origin: values.WEB_URL, 'content-type': 'application/json', 'x-correlation-id': 'b8-model-config-' + Date.now(),
        ...(token ? { authorization: 'Bearer ' + token } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    fixed(response.ok, 'MODEL_METADATA_HTTP_' + response.status);
    const result = await response.json(); fixed(result.success === true, 'MODEL_METADATA_REJECTED'); return result.data;
  });
  const login = await request('/auth/login', 'POST', undefined, { username: credentials.admins[0].username, password: credentials.admins[0].password });
  return (path, method = 'GET', body) => request(path, method, login.accessToken, body);
}
async function counters() {
  return withTestDatabase(async db => {
    const { rows: [project] } = await db.query("SELECT id FROM project_profile WHERE code='ai-itrade-test' AND status='active' AND deleted_at IS NULL");
    fixed(project, 'MODEL_PROJECT_UNAVAILABLE');
    const { rows: [counts] } = await db.query(`SELECT count(*)::int AS current,
      count(*) FILTER (WHERE q.created_at AT TIME ZONE 'UTC' <= $2::timestamptz)::int AS baseline
      FROM ai_evaluation_budget_reservation q JOIN ai_evaluation_budget_run b ON b.id=q.run_id
      WHERE b.project_id=$1 AND b.run_key='application:2026-11'`, [project.id, startedAt]);
    const { rows: active } = await db.query("SELECT id FROM ai_agent_run WHERE project_id=$1 AND status IN ('queued','running')", [project.id]);
    fixed(active.length === 0, 'MODEL_WORK_IN_FLIGHT');
    return { projectId: project.id, baselineSlots: counts.baseline, currentSlots: counts.current, requestHardLimit: counts.baseline + addedRequests };
  });
}
async function plan() {
  const { owner, values } = loadTestState(); key();
  const count = await counters(), api = await adminApi(), current = await api('/admin/ai/center/configuration');
  // The original Admin DTO intentionally omits projectId; compare its version/content to the checked project row.
  await withTestDatabase(async db => {
    const { rows: [scoped] } = await db.query("SELECT version,config_value FROM scoped_config WHERE scope='project' AND scope_id=$1 AND plugin_code='aij-ai' AND config_key='ai.center.catalog' AND status='active' AND deleted_at IS NULL", [count.projectId]);
    fixed(scoped && scoped.version === current.version && isDeepStrictEqual(JSON.parse(scoped.config_value), current.catalog), 'MODEL_PROJECT_MISMATCH');
  });
  fixed(count.requestHardLimit <= 9999 && count.currentSlots <= count.requestHardLimit, 'MODEL_BATCH_REQUEST_LIMIT');
  const catalog = structuredClone(current.catalog), marketing = catalog.agents.find(a => a.code === 'itrade-marketing-copy-v1');
  const model = catalog.models.find(m => m.code === marketing?.modelCode), provider = catalog.providers.find(p => p.code === model?.providerCode);
  fixed(marketing && model && provider && model.capability === 'text' && model.upstreamModel === 'deepseek-flash' && provider.vendor === 'deepseek', 'MODEL_CATALOG_CHANGED');
  fixed(model.contextTokens === 8192 && model.maxOutputTokens <= 1500 && BigInt(model.inputNanosPerMillion) >= 2000000000n && BigInt(model.outputNanosPerMillion) >= 8000000000n, 'MODEL_PRICE_OR_BOUNDS_CHANGED');
  fixed(BigInt(catalog.monthlyBudgetNanos) <= 1000000000n && BigInt(catalog.workspaceMonthlyBudgetNanos) <= 1000000000n, 'MODEL_EXISTING_FEE_LIMIT_CHANGED');
  const hashes = JSON.parse(values.AI_CENTER_PRIVATE_SNAPSHOT_HASHES), codes = JSON.parse(values.AI_CENTER_PRIVATE_AGENT_CODES);
  const snapshot = agent => ({ agent, model, provider, skills: [] });
  fixed(hashes[marketing.code] === privateAiSnapshotDigest(snapshot(marketing)), 'MODEL_MARKETING_SNAPSHOT_CHANGED');
  const agent = { code: TRADE_AGENT_CODE, name: 'AI-iTrade synthetic trade recognition', modelCode: model.code, skillCodes: [],
    instructions: TRADE_INSTRUCTIONS, inputFields: [...TRADE_INPUT_FIELDS], outputFormat: 'text', outputFields: [], enabled: true, published: true, revision: 1 };
  const existing = catalog.agents.find(a => a.code === TRADE_AGENT_CODE);
  if (existing) {
    fixed(existsSync(planPath) && isDeepStrictEqual(existing, agent), 'MODEL_PREEXISTING_TRADE_AGENT_CHANGED');
  } else catalog.agents.push(agent);
  const hash = privateAiSnapshotDigest(snapshot(agent));
  const credentialName = /^env:\/\/(AIJ_SECRET_[A-Z0-9_]+)$/.exec(provider.credentialRef)?.[1];
  fixed(credentialName, 'MODEL_SECRET_REFERENCE_CHANGED');
  const result = { instanceId: owner.instanceId, startedAt, ...count, addedRequests, expectedVersion: current.version,
    beforeCatalogHash: privateAiSnapshotDigest(current.catalog), catalog, agentCode: TRADE_AGENT_CODE, promptVersion: TRADE_PROMPT_VERSION,
    snapshotHash: hash, hashes: { ...hashes, [TRADE_AGENT_CODE]: hash }, codes: [...new Set([...codes, TRADE_AGENT_CODE])], credentialName,
    budgetNanos: catalog.monthlyBudgetNanos, workspaceBudgetNanos: catalog.workspaceMonthlyBudgetNanos, priceSource, preparedAt: new Date().toISOString() };
  privateJson(planPath, result);
  return result;
}
async function prepare() {
  const p = await plan(), { values } = loadTestState();
  const patch = { AI_CENTER_MAX_REQUESTS: String(p.requestHardLimit), AI_CENTER_PRIVATE_AGENT_CODES: JSON.stringify(p.codes),
    AI_CENTER_PRIVATE_SNAPSHOT_HASHES: JSON.stringify(p.hashes), [p.credentialName]: key() };
  const changedKeys = Object.keys(patch).filter(name => values[name] !== patch[name]);
  const after = readFileSync(paths.env, 'utf8').trimEnd() + '\n' + changedKeys.map(name => name + "='" + patch[name] + "'").join('\n') + '\n';
  const parsed = parseEnv(after);
  for (const name of ['TEST_DATABASE_URL', 'DATABASE_URL', 'JWT_SECRET', 'CLIENT_JWT_SECRET', 'COOKIE_PREFIX', 'WEB_PORT', 'API_PORT', 'LOCAL_STORAGE_ROOT', 'CLIENT_AUTH_NOTIFICATION_ADAPTER'])
    fixed(parsed[name] === values[name], 'MODEL_UNRELATED_CONFIGURATION_CHANGED');
  fixed(parsed[p.credentialName] === patch[p.credentialName], 'MODEL_CREDENTIAL_SERIALIZATION_FAILED');
  if (changedKeys.length) writeFileSync(paths.env, after, { mode: 0o600 });
  loadTestState(); return { ...safe(p), status: 'B8_PRIVATE_MODEL_PREPARED', changedKeys, restartRequired: changedKeys.length > 0 };
}
async function publish() {
  const p = JSON.parse(readFileSync(planPath, 'utf8')), { owner, values } = loadTestState();
  fixed(p.instanceId === owner.instanceId, 'MODEL_PLAN_OWNER_CHANGED');
  fixed(values.AI_CENTER_MAX_REQUESTS === String(p.requestHardLimit) && JSON.parse(values.AI_CENTER_PRIVATE_AGENT_CODES).includes(TRADE_AGENT_CODE) &&
    JSON.parse(values.AI_CENTER_PRIVATE_SNAPSHOT_HASHES)[TRADE_AGENT_CODE] === p.snapshotHash, 'MODEL_PRIVATE_RUNTIME_NOT_PREPARED');
  await counters();
  const api = await adminApi(), current = await api('/admin/ai/center/configuration');
  if (!isDeepStrictEqual(current.catalog, p.catalog)) {
    fixed(current.version === p.expectedVersion && privateAiSnapshotDigest(current.catalog) === p.beforeCatalogHash, 'MODEL_CATALOG_CONCURRENT_CHANGE');
    await api('/admin/ai/center/configuration', 'PUT', { expectedVersion: current.version, catalog: p.catalog });
  }
  const verified = await api('/admin/ai/center/configuration');
  fixed(isDeepStrictEqual(verified.catalog, p.catalog), 'MODEL_CATALOG_READBACK_MISMATCH');
  const result = { ...safe(p), status: 'B8_MODEL_METADATA_READY', configurationVersion: verified.version, modelRequests: 0, observedAt: new Date().toISOString() };
  writeFileSync(evidencePath, JSON.stringify(result, null, 2) + '\n', { mode: 0o600 }); return result;
}
function safe(p) { return { projectId: p.projectId, baselineSlots: p.baselineSlots, currentSlots: p.currentSlots,
  requestHardLimit: p.requestHardLimit, addedRequests: p.addedRequests, budgetNanos: p.budgetNanos, workspaceBudgetNanos: p.workspaceBudgetNanos,
  agentCode: p.agentCode, promptVersion: p.promptVersion, snapshotHash: p.snapshotHash, priceSource, modelRequests: 0 }; }
async function probe() {
  const transport = new AiCenterHttpTransport(), credential = key(), checks = [];
  for (const path of ['/v1/models', '/user/balance']) {
    await withTestDatabase(async () => {});
    const response = await transport.request('https://api.deepseek.com' + path, { method: 'GET', redirect: 'error', signal: AbortSignal.timeout(15000), headers: { authorization: 'Bearer ' + credential } });
    const check = { path, status: response.status }; checks.push(check);
    fixed(response.ok, 'MODEL_READONLY_PROBE_REJECTED'); const data = await response.json();
    if (path.endsWith('models')) { check.canonicalModelListed = data.data?.some(row => row.id === 'deepseek-flash') === true; fixed(check.canonicalModelListed, 'MODEL_CANONICAL_MODEL_UNAVAILABLE'); }
    else { check.accountAvailable = data.is_available === true; fixed(check.accountAvailable, 'MODEL_ACCOUNT_UNAVAILABLE'); }
  }
  const result = { status: 'B8_MODEL_READONLY_REACHABLE', checks, modelRequests: 0, secretsReported: false };
  writeFileSync(resolve(root, '.artifacts/itrade-test/B8-model-readonly-probe.json'), JSON.stringify(result, null, 2) + '\n', { mode: 0o600 }); return result;
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) try {
  assert.equal(process.argv.length, 3); const action = process.argv[2]; fixed(['plan', 'prepare', 'publish', 'probe'].includes(action), 'MODEL_CONFIGURATION_USAGE');
  console.log(JSON.stringify(action === 'plan' ? { ...safe(await plan()), status: 'B8_MODEL_PLAN' } : action === 'prepare' ? await prepare() : action === 'publish' ? await publish() : await probe()));
} catch (error) { console.error(JSON.stringify({ status: 'REJECTED', reason: error.code ?? error.message?.split('\n')[0] ?? 'MODEL_CONFIGURATION_FAILED' })); process.exitCode = 1; }
