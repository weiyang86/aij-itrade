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
const { ENTERPRISE_KNOWLEDGE_AGENT_CODE: code, ENTERPRISE_KNOWLEDGE_PROMPT_VERSION: promptVersion, ENTERPRISE_KNOWLEDGE_INPUT_FIELDS: inputFields,
  ENTERPRISE_KNOWLEDGE_INSTRUCTIONS: instructions } = require(resolve(root, 'apps/api/src/plugins/ai-itrade/enterprise-knowledge-runtime/prompt.ts'));
const { privateAiSnapshotDigest: digest } = require(resolve(root, 'apps/api/src/plugins/aij-ai/ai-center-private-agents.ts'));
const startedAt = '2026-11-29T12:01:26Z', planPath = resolve(directory, 'B11-model-plan.json');
const evidencePath = resolve(root, '.artifacts/itrade-test/B11-model-configuration.json');
async function counts() {
  return withTestDatabase(async db => {
    const { rows: [project] } = await db.query("SELECT id FROM project_profile WHERE code='ai-itrade-test' AND status='active' AND deleted_at IS NULL"); assert.ok(project);
    const { rows: [count] } = await db.query(`SELECT count(*)::int AS current,
      count(*) FILTER(WHERE q.created_at AT TIME ZONE 'UTC'<$2::timestamptz)::int AS baseline
      FROM ai_evaluation_budget_reservation q JOIN ai_evaluation_budget_run b ON b.id=q.run_id
      WHERE b.project_id=$1 AND b.run_key='application:2026-11'`, [project.id, startedAt]);
    const { rows: active } = await db.query("SELECT id FROM ai_agent_run WHERE project_id=$1 AND status IN ('queued','running')", [project.id]);
    assert.equal(active.length, 0); assert.ok(count.current <= 32 && count.current - count.baseline <= 8);
    return { projectId: project.id, currentSlots: count.current, baselineSlots: count.baseline };
  });
}
const safe = p => ({ agentCode: code, promptVersion, snapshotHash: p.snapshotHash, ...p.count, existingRequestHardLimit: 32,
  batchNewRequestLimit: 8, remainingOriginalSlots: 32 - p.count.currentSlots, budgetNanos: p.catalog.monthlyBudgetNanos,
  modelRequests: 0, historicalSnapshotsPreserved: true });
async function plan() {
  const { owner, values } = loadTestState(), count = await counts(); assert.equal(values.AI_CENTER_MAX_REQUESTS, '32');
  const api = await adminApi(), current = await api('/admin/ai/center/configuration');
  await withTestDatabase(async db => {
    const { rows: [row] } = await db.query("SELECT version,config_value FROM scoped_config WHERE scope='project' AND scope_id=$1 AND plugin_code='aij-ai' AND config_key='ai.center.catalog' AND status='active' AND deleted_at IS NULL", [count.projectId]);
    assert.ok(row && row.version === current.version && isDeepStrictEqual(JSON.parse(row.config_value), current.catalog));
  });
  const catalog = structuredClone(current.catalog), previous = catalog.agents.find(a => a.code === 'itrade-trade-recognition-v1');
  const model = catalog.models.find(m => m.code === previous?.modelCode), provider = catalog.providers.find(p => p.code === model?.providerCode);
  assert.ok(previous && model && provider && model.capability === 'text' && model.upstreamModel === 'deepseek-flash' && provider.vendor === 'deepseek');
  assert.ok(model.contextTokens === 8192 && model.maxOutputTokens <= 1500 && BigInt(model.inputNanosPerMillion) >= 2000000000n
    && BigInt(model.outputNanosPerMillion) >= 8000000000n && BigInt(catalog.monthlyBudgetNanos) <= 1000000000n
    && BigInt(catalog.workspaceMonthlyBudgetNanos) <= 1000000000n);
  const hashes = JSON.parse(values.AI_CENTER_PRIVATE_SNAPSHOT_HASHES), codes = JSON.parse(values.AI_CENTER_PRIVATE_AGENT_CODES);
  const snapshot = agent => ({ agent, model, provider, skills: [] });
  for (const original of codes) {
    const agent = catalog.agents.find(a => a.code === original); assert.ok(agent && codes.includes(original) && hashes[original] === digest(snapshot(agent)));
  }
  const credentialName = /^env:\/\/(AIJ_SECRET_[A-Z0-9_]+)$/.exec(provider.credentialRef)?.[1];
  assert.ok(credentialName && typeof values[credentialName] === 'string' && values[credentialName].length >= 16);
  const agent = { code, name: 'AI-iTrade synthetic sourced enterprise knowledge', modelCode: model.code, skillCodes: [], instructions,
    inputFields: [...inputFields], outputFormat: 'text', outputFields: [], enabled: true, published: true, revision: 1 };
  const existing = catalog.agents.find(a => a.code === code);
  if (existing) assert.ok(existsSync(planPath) && isDeepStrictEqual(existing, agent)); else catalog.agents.push(agent);
  const p = { instanceId: owner.instanceId, startedAt, count, expectedVersion: current.version, beforeCatalogHash: digest(current.catalog),
    catalog, snapshotHash: digest(snapshot(agent)), hashes: { ...hashes, [code]: digest(snapshot(agent)) }, codes: [...new Set([...codes, code])] };
  privateJson(planPath, p); return p;
}
async function prepare() {
  const p = await plan(), { values } = loadTestState();
  const patch = { AI_CENTER_PRIVATE_AGENT_CODES: JSON.stringify(p.codes), AI_CENTER_PRIVATE_SNAPSHOT_HASHES: JSON.stringify(p.hashes) };
  const changedKeys = Object.keys(patch).filter(name => values[name] !== patch[name]);
  const after = readFileSync(paths.env, 'utf8').trimEnd() + '\n' + changedKeys.map(name => name + "='" + patch[name] + "'").join('\n') + '\n';
  const parsed = parseEnv(after);
  for (const [key, value] of Object.entries(values)) if (!Object.hasOwn(patch, key)) assert.equal(parsed[key], value);
  if (changedKeys.length) writeFileSync(paths.env, after, { mode: 0o600 }); loadTestState();
  return { ...safe(p), status: 'B11_PRIVATE_MODEL_PREPARED', changedKeys, restartRequired: changedKeys.length > 0 };
}
async function publish() {
  const p = JSON.parse(readFileSync(planPath, 'utf8')), { owner, values } = loadTestState(); assert.equal(p.instanceId, owner.instanceId);
  assert.equal(values.AI_CENTER_MAX_REQUESTS, '32'); assert.equal(JSON.parse(values.AI_CENTER_PRIVATE_SNAPSHOT_HASHES)[code], p.snapshotHash);
  assert.ok(JSON.parse(values.AI_CENTER_PRIVATE_AGENT_CODES).includes(code)); await counts();
  const api = await adminApi(), current = await api('/admin/ai/center/configuration');
  if (!isDeepStrictEqual(current.catalog, p.catalog)) {
    assert.equal(current.version, p.expectedVersion); assert.equal(digest(current.catalog), p.beforeCatalogHash);
    await api('/admin/ai/center/configuration', 'PUT', { expectedVersion: current.version, catalog: p.catalog });
  }
  const verified = await api('/admin/ai/center/configuration'); assert.deepEqual(verified.catalog, p.catalog);
  const result = { ...safe(p), status: 'B11_MODEL_METADATA_READY', configurationVersion: verified.version, observedAt: new Date().toISOString() };
  writeFileSync(evidencePath, JSON.stringify(result, null, 2) + '\n', { mode: 0o600 }); return result;
}
async function enableQuestionsUi() {
  const proof = JSON.parse(readFileSync(resolve(root, '.artifacts/itrade-test/B11-knowledge-acceptance.json'), 'utf8'));
  assert.equal(proof.status, 'CHECKS_VERIFIED_OWNER_CHECK_PENDING'); assert.equal(proof.crud, 'PASS'); assert.equal(proof.questions, 'PASS');
  assert.equal(proof.questionIds.length, 3); await counts();
  const { values } = loadTestState(), key = 'AI_ITRADE_KNOWLEDGE_QUESTIONS_ENABLED';
  if (values[key] !== 'true') {
    const after = readFileSync(paths.env, 'utf8').trimEnd() + '\n' + key + "='true'\n";
    const parsed = parseEnv(after);
    for (const [name, value] of Object.entries(values)) if (name !== key) assert.equal(parsed[name], value);
    writeFileSync(paths.env, after, { mode: 0o600 }); loadTestState();
  }
  return { status: 'B11_QUESTIONS_UI_ENABLED_AFTER_THREE_REAL_RUNS', changedKey: key, modelRequests: 0, restartRequired: true };
}
try {
  assert.equal(process.argv.length, 3); const action = process.argv[2]; assert.ok(['plan', 'prepare', 'publish', 'enable-ui'].includes(action));
  console.log(JSON.stringify(action === 'plan' ? { ...safe(await plan()), status: 'B11_MODEL_PLAN' } : action === 'prepare' ? await prepare() : action === 'enable-ui' ? await enableQuestionsUi() : await publish()));
} catch { console.error(JSON.stringify({ status: 'REJECTED', test: 'b11-original-catalog-target-and-budget' })); process.exitCode = 1; }
