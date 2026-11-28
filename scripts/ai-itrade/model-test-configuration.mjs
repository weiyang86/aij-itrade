// Coordinator-only model wiring; credentials stay in the project's ignored test environment.
import assert from 'node:assert/strict';
import { randomUUID, createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { isDeepStrictEqual, parseEnv } from 'node:util';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { root, paths, loadTestState, privateJson } from './test-config.mjs';
import { withTestDatabase } from './test-database.mjs';
import { readSyntheticCredentials } from './test-seed.mjs';
import { enterpriseAccountsPath } from './enterprise-fixtures/main.mjs';
import { buildFixture, stableId } from './enterprise-fixtures/fixtures.mjs';

const credentialKey = 'AIJ_SECRET_AI_ITRADE_TEST_MARKETING_MODEL_KEY', ref = 'env://' + credentialKey;
const evidenceFile = resolve(root, '.artifacts/itrade-test/B7-model-configuration.json');
const referenceFile = resolve(root, '.local-data/ai-itrade/test/B7-model-owner.json');
export const modelPolicy = Object.freeze({ provider: 'deepseek', upstreamModel: 'deepseek-flash',
  contextTokens: 8192, maxOutputTokens: 1500, maxRequests: 20,
  inputNanosPerMillion: '2000000000', outputNanosPerMillion: '8000000000',
  budgetNanos: '1000000000', currency: 'CNY',
  priceSource: 'https://api-docs.deepseek.com/zh-cn/quick_start/pricing/' });

export async function probeModelConfiguration() {
  await prepareModelTestConfiguration('plan');
  const source = parseEnv(readFileSync(resolve(root, '.env.local'), 'utf8'));
  const require = createRequire(resolve(root, 'apps/api/package.json'));
  require('ts-node').register({ project: resolve(root, 'apps/api/tsconfig.json'), transpileOnly: true });
  const { AiCenterHttpTransport } = require(resolve(root, 'apps/api/src/plugins/aij-ai/ai-center-provider.ts'));
  const transport = new AiCenterHttpTransport(), checks = [];
  for (const path of ['/v1/models', '/user/balance']) {
    await withTestDatabase(async () => {});
    const response = await transport.request('https://api.deepseek.com' + path, { method: 'GET', redirect: 'error',
      headers: { authorization: 'Bearer ' + source.AI_API_KEY }, signal: AbortSignal.timeout(15000) });
    const check = { path, status: response.status }; checks.push(check);
    if (!response.ok) { await response.body?.cancel(); continue; }
    const data = await response.json();
    if (path.endsWith('models')) check.canonicalModelListed = data.data?.some(item => item.id === modelPolicy.upstreamModel) === true;
    else { check.accountAvailable = data.is_available === true; check.currencies = data.balance_infos?.map(item => item.currency); }
  }
  const result = { status: checks.every(check => check.status === 200) ? 'UPSTREAM_READONLY_REACHABLE' : 'UPSTREAM_READONLY_REJECTED', checks, modelRequests: 0, secretsReported: false };
  writeFileSync(resolve(root, '.artifacts/itrade-test/B7-model-readonly-probe.json'), JSON.stringify(result, null, 2) + '\n', { mode: 0o600 });
  return result;
}

export async function prepareModelTestConfiguration(action = 'plan') {
  assert.ok(['plan', 'prepare'].includes(action));
  return withTestDatabase(async (db, identity, values, owner) => {
    const sourcePath = resolve(root, '.env.local');
    execFileSync('git', ['check-ignore', '--quiet', sourcePath], { cwd: root, stdio: 'ignore' });
    const source = parseEnv(readFileSync(sourcePath, 'utf8'));
    const url = new URL(source.AI_BASE_URL);
    assert.equal(url.protocol, 'https:'); assert.equal(url.hostname, 'api.deepseek.com');
    assert.equal(url.username, ''); assert.equal(url.password, ''); assert.equal(url.search, ''); assert.equal(url.hash, '');
    assert.ok(['', '/', '/v1', '/v1/'].includes(url.pathname));
    assert.ok(['deepseek-v4-flash', 'deepseek-flash'].includes(source.AI_MODEL));
    assert.ok(typeof source.AI_API_KEY === 'string' && source.AI_API_KEY.length >= 16 && source.AI_API_KEY.length <= 2048);
    assert.ok(!/[\r\n']/.test(source.AI_API_KEY), 'Credential cannot be represented safely in the private environment');
    const { rows: queued } = await db.query("SELECT id FROM ai_agent_run WHERE status IN ('queued','running') LIMIT 1");
    assert.equal(queued.length, 0, 'Resolve existing AI work before changing model runtime configuration');
    const patch = { [credentialKey]: source.AI_API_KEY,
      ENABLED_PLUGINS: [...new Set([...values.ENABLED_PLUGINS.split(',').filter(Boolean), 'aij-ai'])].join(','),
      ASYNC_RUNTIME_ENABLED: 'true', AI_CENTER_LIVE_ENABLED: 'true', AI_CENTER_CLIENT_EXECUTION_ENABLED: 'false',
      AI_DEEPSEEK_LIVE_ENABLED: 'true', AI_DEEPSEEK_UPSTREAM_CONFIRMED: 'true', AI_DEEPSEEK_DATA_CLASS: 'synthetic-or-deidentified',
      AI_CENTER_MAX_REQUESTS: String(modelPolicy.maxRequests), AI_CENTER_PRIVATE_AGENT_CODES: '["itrade-marketing-copy-v1"]' };
    const changed = Object.entries(patch).filter(([key, value]) => values[key] !== value);
    if (action === 'prepare' && changed.length) {
      if (!existsSync(referenceFile)) privateJson(referenceFile, { instanceId: owner.instanceId, ref, policy: modelPolicy });
      const registered = JSON.parse(readFileSync(referenceFile, 'utf8'));
      assert.equal(registered.instanceId, owner.instanceId); assert.equal(registered.ref, ref);
      const before = readFileSync(paths.env, 'utf8');
      const after = before.trimEnd() + '\n' + changed.map(([key, value]) => key + "='" + value + "'").join('\n') + '\n';
      const parsed = parseEnv(after);
      for (const key of ['TEST_DATABASE_URL', 'DATABASE_URL', 'JWT_SECRET', 'CLIENT_JWT_SECRET', 'COOKIE_PREFIX', 'WEB_PORT', 'API_PORT', 'LOCAL_STORAGE_ROOT', 'CLIENT_AUTH_NOTIFICATION_ADAPTER'])
        assert.equal(parsed[key], values[key], 'Unrelated private runtime configuration changed');
      assert.equal(parsed[credentialKey], source.AI_API_KEY);
      writeFileSync(paths.env, after, { mode: 0o600 });
      loadTestState();
    }
    return { status: action === 'prepare' ? 'PRIVATE_MODEL_RUNTIME_PREPARED' : 'MODEL_RUNTIME_PLAN', identity,
      policy: modelPolicy, changedKeys: changed.map(([key]) => key), providerConflictResolvedInTestOnly: source.AI_PROVIDER !== 'deepseek',
      sourceFileChanged: false, credentialValuesReported: false, networkModelRequests: 0 };
  });
}

function marketingCatalog(current) {
  const require = createRequire(resolve(root, 'apps/api/package.json'));
  require('ts-node').register({ project: resolve(root, 'apps/api/tsconfig.json'), transpileOnly: true });
  const { MARKETING_AGENT_CODE, MARKETING_INPUT_FIELDS, MARKETING_INSTRUCTIONS } = require(resolve(root, 'apps/api/src/plugins/ai-itrade/model-execution/types.ts'));
  const provider = { code: 'itrade-deepseek', name: 'AI-iTrade synthetic model test', vendor: 'deepseek', baseUrl: 'https://api.deepseek.com/v1', credentialRef: ref, enabled: true, liveEnabled: true, revision: 1 };
  const model = { code: 'itrade-marketing-text', name: 'AI-iTrade marketing text', providerCode: provider.code, upstreamModel: modelPolicy.upstreamModel, capability: 'text', enabled: true,
    contextTokens: modelPolicy.contextTokens, maxOutputTokens: modelPolicy.maxOutputTokens, tokenParameter: 'max_tokens',
    inputNanosPerMillion: modelPolicy.inputNanosPerMillion, outputNanosPerMillion: modelPolicy.outputNanosPerMillion,
    imageNanos: '1', imageSize: '1024x1024', imageQuality: 'low', imageBase64Format: false, revision: 1 };
  const agent = { code: MARKETING_AGENT_CODE, name: 'AI-iTrade marketing copy draft', modelCode: model.code, skillCodes: [], instructions: MARKETING_INSTRUCTIONS,
    inputFields: [...MARKETING_INPUT_FIELDS], outputFormat: 'text', outputFields: [], enabled: true, published: true, revision: 1 };
  const merge = (rows, item) => {
    const existing = rows.find(row => row.code === item.code);
    if (existing) assert.deepEqual({ ...existing, revision: 1 }, item, 'Existing model catalog entry differs; review it before changing');
    return existing ? rows : [...rows, item];
  };
  return { ...current, providers: merge(current.providers, provider), models: merge(current.models, model), agents: merge(current.agents, agent),
    monthlyBudgetNanos: (BigInt(current.monthlyBudgetNanos) < BigInt(modelPolicy.budgetNanos) ? current.monthlyBudgetNanos : modelPolicy.budgetNanos),
    workspaceMonthlyBudgetNanos: (BigInt(current.workspaceMonthlyBudgetNanos) < BigInt(modelPolicy.budgetNanos) ? current.workspaceMonthlyBudgetNanos : modelPolicy.budgetNanos) };
}

export async function applyModelTestMetadata() {
  const base = readSyntheticCredentials(), { owner } = loadTestState();
  const extra = JSON.parse(readFileSync(enterpriseAccountsPath, 'utf8'));
  assert.equal(base.instanceId, owner.instanceId); assert.equal(extra.instanceId, owner.instanceId);
  const fixture = buildFixture(base, extra), run = 'b7-model-setup-' + randomUUID(), checks = [];
  let ready = false;
  for (let attempt = 0; attempt < 30 && !ready; attempt++) {
    await withTestDatabase(async (_db, _identity, values) => {
      try { ready = (await fetch(values.NEXT_PUBLIC_API_URL + '/ready', { signal: AbortSignal.timeout(1500) })).status === 200; }
      catch { ready = false; }
    });
    if (!ready) await new Promise(done => setTimeout(done, 500));
  }
  assert.ok(ready, 'Owned API must be ready before model metadata writes');
  async function request(path, method = 'GET', token, body) {
    return withTestDatabase(async (_db, _identity, values) => {
      const response = await fetch(values.NEXT_PUBLIC_API_URL + path, { method, redirect: 'error', signal: AbortSignal.timeout(20000),
        headers: { origin: values.WEB_URL, 'content-type': 'application/json', 'x-correlation-id': run + '-' + checks.length,
          ...(token ? { authorization: 'Bearer ' + token } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
      checks.push({ path, method, status: response.status });
      const result = await response.json();
      assert.ok(response.status >= 200 && response.status < 300 && result.success === true, 'Model metadata request rejected: ' + path + ' HTTP ' + response.status);
      return result.data;
    });
  }
  const token = (await request('/auth/login', 'POST', undefined, { username: base.admins[0].username, password: base.admins[0].password })).accessToken;
  let plugins = await request('/admin/plugins', 'GET', token), installed = plugins.installations.find(item => item.pluginCode === 'aij-ai');
  if (!installed) {
    await request('/admin/plugins/aij-ai/install', 'POST', token, { version: '0.1.0' });
    await request('/admin/plugins/aij-ai/enable', 'POST', token);
  } else assert.equal(installed.status, 'enabled', 'Do not restore a previously disabled plugin');
  plugins = await request('/admin/plugins', 'GET', token);
  installed = plugins.installations.find(item => item.pluginCode === 'aij-ai'); assert.equal(installed?.status, 'enabled');
  const refs = await request('/admin/secret-references?page=1&pageSize=100', 'GET', token);
  const existing = refs.items.find(item => item.ref === ref);
  if (existing) { assert.equal(existing.status, 'active'); assert.equal(existing.configured, true); }
  else await request('/admin/secret-references', 'POST', token, { ref });
  const current = await request('/admin/ai/center/configuration', 'GET', token), catalog = marketingCatalog(current.catalog);
  if (!isDeepStrictEqual(current.catalog, catalog)) await request('/admin/ai/center/configuration', 'PUT', token, { expectedVersion: current.version, catalog });
  const grants = await withTestDatabase(async db => {
    await db.query('BEGIN');
    try {
      await db.query("SELECT pg_advisory_xact_lock(hashtext('ai-itrade-b7-model-grants'))");
      let created = 0;
      for (const role of fixture.roles) {
        const { rows: [actual] } = await db.query('SELECT id,workspace_id,code,is_system,status,deleted_at FROM client_workspace_role WHERE id=$1 FOR SHARE', [role.id]);
        assert.ok(actual?.is_system && actual.status === 'active' && actual.deleted_at === null);
        assert.equal(actual.workspace_id, role.workspaceId); assert.equal(actual.code, role.code);
        for (const code of ['workspace.ai.read', 'workspace.ai.execute']) {
          let { rows: [permission] } = await db.query('SELECT id,code,status,deleted_at FROM client_workspace_permission WHERE code=$1', [code]);
          if (!permission) { const id = stableId(base.instanceId, 'b7-model-permission-' + code);
            await db.query("INSERT INTO client_workspace_permission(id,code,name,status,created_at,updated_at) VALUES($1,$2,$3,'active',now(),now())", [id, code, code]); permission = { id, status: 'active', deleted_at: null }; created++; }
          assert.equal(permission.status, 'active'); assert.equal(permission.deleted_at, null);
          const { rows: [grant] } = await db.query('SELECT id,deleted_at FROM client_workspace_role_permission WHERE role_id=$1 AND permission_id=$2', [role.id, permission.id]);
          if (grant) assert.equal(grant.deleted_at, null, 'Never restore a revoked grant');
          else { await db.query('INSERT INTO client_workspace_role_permission(id,role_id,permission_id,created_at,updated_at) VALUES($1,$2,$3,now(),now())', [stableId(base.instanceId, 'b7-model-grant-' + role.id + '-' + code), role.id, permission.id]); created++; }
        }
      }
      await db.query('COMMIT'); return { created, existingGrantsChanged: false };
    } catch (error) { await db.query('ROLLBACK'); throw error; }
  });
  const readback = await request('/admin/ai/center/configuration', 'GET', token);
  assert.deepEqual(readback.catalog, catalog);
  const agent = catalog.agents.find(row => row.code === 'itrade-marketing-copy-v1');
  const model = catalog.models.find(row => row.code === agent.modelCode);
  const provider = catalog.providers.find(row => row.code === model.providerCode);
  const require = createRequire(resolve(root, 'apps/api/package.json'));
  const { privateAiSnapshotDigest } = require(resolve(root, 'apps/api/src/plugins/aij-ai/ai-center-private-agents.ts'));
  const snapshotDigest = privateAiSnapshotDigest({ agent, model, provider, skills: [] });
  // Install the exact original-owner snapshot contract before the coordinator enables any generation.
  await withTestDatabase(async () => {
    const { values } = loadTestState(), hashes = JSON.stringify({ [agent.code]: snapshotDigest });
    if (values.AI_CENTER_PRIVATE_SNAPSHOT_HASHES !== hashes)
      writeFileSync(paths.env, readFileSync(paths.env, 'utf8').trimEnd() + "\nAI_CENTER_PRIVATE_SNAPSHOT_HASHES='" + hashes + "'\n", { mode: 0o600 });
    loadTestState();
  });
  const report = { status: 'MODEL_METADATA_READY', modelRequests: 0, checks, grants, catalogVersion: readback.version,
    catalogSha256: createHash('sha256').update(JSON.stringify(catalog)).digest('hex'), snapshotDigest, runtimeRestartRequired: true, policy: modelPolicy };
  writeFileSync(evidenceFile, JSON.stringify(report, null, 2) + '\n', { mode: 0o600 });
  return report;
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    assert.equal(process.argv.length, 3);
    const action = process.argv[2]; assert.ok(['plan', 'prepare', 'apply', 'probe'].includes(action));
    console.log(JSON.stringify(action === 'apply' ? await applyModelTestMetadata() : action === 'probe' ? await probeModelConfiguration() : await prepareModelTestConfiguration(action)));
  } catch (error) { console.error(JSON.stringify({ status: 'REJECTED', reason: error.code ?? error.message?.split('\n')[0] })); process.exitCode = 1; }
}
