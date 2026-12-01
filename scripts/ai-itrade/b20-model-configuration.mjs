// Root-only: extend the original catalog/private allowlist, never submit inference or change budget.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { isDeepStrictEqual, parseEnv } from 'node:util';
import { root, directory, paths, loadTestState, privateJson } from './test-config.mjs';
import { withTestDatabase } from './test-database.mjs';
import { adminApi } from './b8-model-configuration.mjs';
const require = createRequire(resolve(root, 'apps/api/package.json'));
require('ts-node').register({ project: resolve(root, 'apps/api/tsconfig.json'), transpileOnly: true });
const { MARKETING_PLAN_AGENT_CODE: code, MARKETING_PLAN_PROMPT_VERSION: promptVersion, MARKETING_PLAN_INPUT_FIELDS: inputFields,
  MARKETING_PLAN_INSTRUCTIONS: instructions } = require(resolve(root, 'apps/api/src/plugins/ai-itrade/model-execution/marketing-plan-model.service.ts'));
const { privateAiSnapshotDigest: digest } = require(resolve(root, 'apps/api/src/plugins/aij-ai/ai-center-private-agents.ts'));
const startedAt = '2026-12-01T14:56:15Z', planPath = resolve(directory, 'B20-model-plan.json');
const evidencePath = resolve(root, '.artifacts/itrade-test/B20-model-configuration.json');
let stage = 'start';
async function counts() {
  return withTestDatabase(async db => {
    const { rows: [project] } = await db.query("SELECT id FROM project_profile WHERE code='ai-itrade-test' AND status='active' AND deleted_at IS NULL"); assert.ok(project);
    const { rows: [count] } = await db.query(`SELECT count(*)::int AS current,
      count(*) FILTER(WHERE q.created_at AT TIME ZONE 'UTC'<$2::timestamptz)::int AS baseline
      FROM ai_evaluation_budget_reservation q JOIN ai_evaluation_budget_run b ON b.id=q.run_id
      WHERE b.project_id=$1 AND b.run_key='application:2026-11'`, [project.id, startedAt]);
    const { rows: active } = await db.query("SELECT id FROM ai_agent_run WHERE project_id=$1 AND status IN ('queued','running')", [project.id]);
    assert.equal(active.length, 0); assert.ok(count.current <= 44 && count.current - count.baseline <= 2);
    return { projectId: project.id, currentSlots: count.current, baselineSlots: count.baseline };
  });
}
const safe = p => ({ agentCode: code, promptVersion, snapshotHash: p.snapshotHash, ...p.count, existingRequestHardLimit: 44,
  batchNewRequestLimit: 2, remainingOriginalSlots: 44 - p.count.currentSlots, budgetNanos: p.catalog.monthlyBudgetNanos,
  modelRequests: 0, historicalSnapshotsPreserved: true });
async function plan() {
  stage = 'actual-original-budget';
  const { owner, values } = loadTestState(), count = await counts(); assert.equal(values.AI_CENTER_MAX_REQUESTS, '44');
  stage = 'original-admin-configuration-read';
  const api = await adminApi(), current = await api('/admin/ai/center/configuration');
  stage = 'original-config-version-binding';
  await withTestDatabase(async db => {
    const { rows: [row] } = await db.query("SELECT version,config_value FROM scoped_config WHERE scope='project' AND scope_id=$1 AND plugin_code='aij-ai' AND config_key='ai.center.catalog' AND status='active' AND deleted_at IS NULL", [count.projectId]);
    assert.ok(row && row.version === current.version && isDeepStrictEqual(JSON.parse(row.config_value), current.catalog));
  });
  const catalog = structuredClone(current.catalog), previous = catalog.agents.find(a => a.code === 'itrade-trade-recognition-v1');
  stage = 'provider-model-pricing-contract';
  const model = catalog.models.find(m => m.code === previous?.modelCode), provider = catalog.providers.find(p => p.code === model?.providerCode);
  assert.ok(previous && model && provider && model.capability === 'text' && model.upstreamModel === 'deepseek-flash' && provider.vendor === 'deepseek');
  assert.ok(model.contextTokens === 8192 && model.maxOutputTokens <= 1500 && BigInt(model.inputNanosPerMillion) >= 2000000000n
    && BigInt(model.outputNanosPerMillion) >= 8000000000n && BigInt(catalog.monthlyBudgetNanos) <= 1000000000n
    && BigInt(catalog.workspaceMonthlyBudgetNanos) <= 1000000000n);
  const hashes = JSON.parse(values.AI_CENTER_PRIVATE_SNAPSHOT_HASHES), codes = JSON.parse(values.AI_CENTER_PRIVATE_AGENT_CODES);
  stage = 'existing-snapshot-hashes';
  const snapshot = agent => ({ agent, model, provider, skills: [] });
  for (const original of ['itrade-marketing-copy-v1', 'itrade-trade-recognition-v1']) {
    const agent = catalog.agents.find(a => a.code === original); assert.ok(agent && codes.includes(original) && hashes[original] === digest(snapshot(agent)));
  }
  const credentialName = /^env:\/\/(AIJ_SECRET_[A-Z0-9_]+)$/.exec(provider.credentialRef)?.[1];
  stage = 'original-secretref-present';
  assert.ok(credentialName && typeof values[credentialName] === 'string' && values[credentialName].length >= 16);
  const agent = { code, name: 'AI-iTrade synthetic sourced marketing insight plan', modelCode: model.code, skillCodes: [], instructions,
    inputFields: [...inputFields], outputFormat: 'text', outputFields: [], enabled: true, published: true, revision: 1 };
  const existing = catalog.agents.find(a => a.code === code);
  if (existing) assert.ok(existsSync(planPath) && isDeepStrictEqual(existing, agent)); else catalog.agents.push(agent);
  const p = { instanceId: owner.instanceId, startedAt, count, expectedVersion: current.version, beforeCatalogHash: digest(current.catalog),
    catalog, snapshotHash: digest(snapshot(agent)), hashes: { ...hashes, [code]: digest(snapshot(agent)) }, codes: [...new Set([...codes, code])] };
  privateJson(planPath, p); return p;
}
async function prepare() {
  // Reuse the guarded read-only plan; publication CAS checks the original catalog again.
  // Avoid another synthetic login or any paid provider probe during private preparation.
  const p = JSON.parse(readFileSync(planPath, 'utf8')), { owner, values } = loadTestState();
  assert.equal(p.instanceId, owner.instanceId); assert.equal(p.startedAt, startedAt);
  await counts(); assert.equal(values.AI_CENTER_MAX_REQUESTS, '44');
  const patch = { AI_CENTER_PRIVATE_AGENT_CODES: JSON.stringify(p.codes), AI_CENTER_PRIVATE_SNAPSHOT_HASHES: JSON.stringify(p.hashes) };
  const changedKeys = Object.keys(patch).filter(name => values[name] !== patch[name]);
  const after = readFileSync(paths.env, 'utf8').trimEnd() + '\n' + changedKeys.map(name => name + "='" + patch[name] + "'").join('\n') + '\n';
  const parsed = parseEnv(after);
  for (const [key, value] of Object.entries(values)) if (!Object.hasOwn(patch, key)) assert.equal(parsed[key], value);
  if (changedKeys.length) writeFileSync(paths.env, after, { mode: 0o600 }); loadTestState();
  return { ...safe(p), status: 'B20_PRIVATE_MODEL_PREPARED', changedKeys, restartRequired: changedKeys.length > 0 };
}
async function refreshPrompt() {
  // Trusted final producer constants, private plan only; original publication CAS remains mandatory.
  const p = JSON.parse(readFileSync(planPath, 'utf8')), { owner } = loadTestState();
  assert.equal(p.instanceId, owner.instanceId); assert.equal(p.startedAt, startedAt); await counts();
  const agent = p.catalog.agents.find(a => a.code === code); assert.ok(agent);
  const model = p.catalog.models.find(m => m.code === agent.modelCode);
  const provider = p.catalog.providers.find(v => v.code === model.providerCode);
  assert.equal(digest({ agent, model, provider, skills: [] }), p.snapshotHash);
  agent.instructions = instructions; agent.inputFields = [...inputFields];
  p.snapshotHash = digest({ agent, model, provider, skills: [] }); p.hashes[code] = p.snapshotHash;
  privateJson(planPath, p); return { ...safe(p), status: 'B20_FINAL_PROMPT_PLAN_REFRESHED', modelRequests: 0 };
}
async function publish() {
  const p = JSON.parse(readFileSync(planPath, 'utf8')), { owner, values } = loadTestState(); assert.equal(p.instanceId, owner.instanceId);
  assert.equal(values.AI_CENTER_MAX_REQUESTS, '44'); assert.equal(JSON.parse(values.AI_CENTER_PRIVATE_SNAPSHOT_HASHES)[code], p.snapshotHash);
  assert.ok(JSON.parse(values.AI_CENTER_PRIVATE_AGENT_CODES).includes(code)); await counts();
  const api = await adminApi(), current = await api('/admin/ai/center/configuration');
  if (!isDeepStrictEqual(current.catalog, p.catalog)) {
    assert.equal(current.version, p.expectedVersion); assert.equal(digest(current.catalog), p.beforeCatalogHash);
    await api('/admin/ai/center/configuration', 'PUT', { expectedVersion: current.version, catalog: p.catalog });
  }
  const verified = await api('/admin/ai/center/configuration'); assert.deepEqual(verified.catalog, p.catalog);
  const result = { ...safe(p), status: 'B20_MODEL_METADATA_READY', configurationVersion: verified.version, observedAt: new Date().toISOString() };
  writeFileSync(evidencePath, JSON.stringify(result, null, 2) + '\n', { mode: 0o600 }); return result;
}
try {
  assert.equal(process.argv.length, 3); const action = process.argv[2]; assert.ok(['plan', 'prepare', 'publish', 'refresh-prompt'].includes(action));
  console.log(JSON.stringify(action === 'plan' ? { ...safe(await plan()), status: 'B20_MODEL_PLAN' }
    : action === 'prepare' ? await prepare() : action === 'refresh-prompt' ? await refreshPrompt() : await publish()));
} catch (error) { console.error(JSON.stringify({ status: 'REJECTED', test: 'b20-original-catalog-target-and-budget', stage,
  errorType: error?.name ?? 'Error' })); process.exitCode = 1; }
