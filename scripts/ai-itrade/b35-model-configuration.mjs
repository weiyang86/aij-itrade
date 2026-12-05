import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { isDeepStrictEqual, parseEnv } from "node:util";
import { root, directory, paths, loadTestState, privateJson } from "./test-config.mjs";
import { withTestDatabase } from "./test-database.mjs";
import { adminApi } from "./b8-model-configuration.mjs";

const [action, ...extra] = process.argv.slice(2);
assert.equal(extra.length, 0);
assert.ok(["plan", "prepare", "publish"].includes(action));
const require = createRequire(resolve(root, "apps/api/package.json"));
require("ts-node").register({ project: resolve(root, "apps/api/tsconfig.json"), transpileOnly: true });
const { privateAiSnapshotDigest: digest } = require(resolve(root, "apps/api/src/plugins/aij-ai/ai-center-private-agents.ts"));
const recognition = require(resolve(root, "apps/api/src/plugins/ai-itrade/model-execution/trade-model-v2.service.ts"));
const analysis = require(resolve(root, "apps/api/src/plugins/ai-itrade/model-execution/trade-analysis-model-v2.service.ts"));
const specifications = [
  { code: recognition.TRADE_V2_AGENT_CODE, name: "AI-iTrade trade recognition v2", instructions: recognition.TRADE_V2_INSTRUCTIONS,
    inputFields: recognition.TRADE_V2_INPUT_FIELDS, source: "itrade-trade-recognition-v1" },
  { code: analysis.TRADE_ANALYSIS_V2_AGENT_CODE, name: "AI-iTrade business and risk analysis v2", instructions: analysis.TRADE_ANALYSIS_V2_INSTRUCTIONS,
    inputFields: analysis.TRADE_ANALYSIS_V2_INPUT_FIELDS, source: "itrade-trade-analysis-v1" },
];
assert.deepEqual(specifications.map(specification => specification.code), ["itrade-trade-recognition-v2", "itrade-trade-analysis-v2"]);
const planPath = resolve(directory, "B35-model-plan.json");
async function assertAccounting() {
  const opening = JSON.parse(readFileSync(".artifacts/itrade-test/B35/model-opening.json", "utf8"));
  const { values } = loadTestState();
  assert.equal(values.AI_CENTER_MAX_REQUESTS, "68");
  return withTestDatabase(async database => {
    const { rows: [budget] } = await database.query(`SELECT b.project_id AS "projectId",b.limit_nanos::text AS "limitNanos",
      b.used_nanos::text AS "usedNanos",count(reservation.id)::int AS slots
      FROM ai_evaluation_budget_run b LEFT JOIN ai_evaluation_budget_reservation reservation ON reservation.run_id=b.id
      WHERE b.id=$1 AND b.run_key='application:2026-11' GROUP BY b.id`, [opening.budget.id]);
    assert.ok(budget);
    assert.equal(budget.projectId, opening.budget.projectId);
    assert.equal(budget.limitNanos, "1000000000");
    assert.ok(budget.slots <= 68 && BigInt(budget.usedNanos) <= 1000000000n);
    const { rows: active } = await database.query("SELECT id FROM ai_agent_run WHERE project_id=$1 AND status IN ('queued','running')", [budget.projectId]);
    assert.equal(active.length, 0, "Resolve active original work before model configuration");
    return budget;
  });
}
async function createPlan() {
  assert.ok(!existsSync(planPath), "Use the existing frozen B35 plan");
  const { owner, values } = loadTestState();
  const accounting = await assertAccounting();
  const api = await adminApi();
  const current = await api("/admin/ai/center/configuration");
  await withTestDatabase(async database => {
    const { rows: [configuration] } = await database.query(`SELECT version,config_value FROM scoped_config
      WHERE scope='project' AND scope_id=$1 AND plugin_code='aij-ai' AND config_key='ai.center.catalog' AND status='active' AND deleted_at IS NULL`, [accounting.projectId]);
    assert.ok(configuration);
    assert.equal(configuration.version, current.version);
    assert.deepEqual(JSON.parse(configuration.config_value), current.catalog);
  });
  const catalog = structuredClone(current.catalog);
  assert.ok(BigInt(catalog.monthlyBudgetNanos) <= 1000000000n && BigInt(catalog.workspaceMonthlyBudgetNanos) <= 1000000000n);
  const codes = JSON.parse(values.AI_CENTER_PRIVATE_AGENT_CODES);
  const hashes = JSON.parse(values.AI_CENTER_PRIVATE_SNAPSHOT_HASHES);
  const originalCodes = [...codes];
  const originalHashes = { ...hashes };
  const additions = [];
  for (const specification of specifications) {
    const source = catalog.agents.find(agent => agent.code === specification.source);
    const model = catalog.models.find(row => row.code === source?.modelCode);
    const provider = catalog.providers.find(row => row.code === model?.providerCode);
    assert.ok(source?.enabled && source.published && model?.capability === "text" && provider?.vendor === "deepseek");
    assert.equal(model.contextTokens, 8192);
    assert.ok(model.maxOutputTokens <= 1500);
    assert.ok(BigInt(model.inputNanosPerMillion) >= 2000000000n && BigInt(model.outputNanosPerMillion) >= 8000000000n);
    assert.equal(hashes[source.code], digest({ agent: source, model, provider, skills: [] }));
    assert.ok(codes.includes(source.code));
    const agent = { code: specification.code, name: specification.name, modelCode: model.code, skillCodes: [],
      instructions: specification.instructions, inputFields: [...specification.inputFields], outputFormat: "text", outputFields: [],
      enabled: true, published: true, revision: 1 };
    assert.ok(!catalog.agents.some(row => row.code === agent.code), "Never replace an existing model snapshot");
    catalog.agents.push(agent);
    codes.push(agent.code);
    hashes[agent.code] = digest({ agent, model, provider, skills: [] });
    additions.push({ code: agent.code, snapshotHash: hashes[agent.code] });
  }
  const plan = { instanceId: owner.instanceId, projectId: accounting.projectId, expectedVersion: current.version,
    beforeCatalogHash: digest(current.catalog), catalog, originalCodes, originalHashes, codes, hashes, additions,
    originalBudgetId: JSON.parse(readFileSync(".artifacts/itrade-test/B35/model-opening.json", "utf8")).budget.id };
  privateJson(planPath, plan, true);
  return plan;
}
const plan = existsSync(planPath) ? JSON.parse(readFileSync(planPath, "utf8")) : await createPlan();
const { owner, values } = loadTestState();
assert.equal(plan.instanceId, owner.instanceId);
const accounting = await assertAccounting();
assert.equal(accounting.projectId, plan.projectId);
let restartRequired = false;
if (action === "prepare") {
  const patch = { AI_CENTER_PRIVATE_AGENT_CODES: JSON.stringify(plan.codes), AI_CENTER_PRIVATE_SNAPSHOT_HASHES: JSON.stringify(plan.hashes) };
  assert.ok(isDeepStrictEqual(JSON.parse(values.AI_CENTER_PRIVATE_AGENT_CODES), plan.originalCodes)
    || isDeepStrictEqual(JSON.parse(values.AI_CENTER_PRIVATE_AGENT_CODES), plan.codes));
  assert.ok(isDeepStrictEqual(JSON.parse(values.AI_CENTER_PRIVATE_SNAPSHOT_HASHES), plan.originalHashes)
    || isDeepStrictEqual(JSON.parse(values.AI_CENTER_PRIVATE_SNAPSHOT_HASHES), plan.hashes));
  const before = readFileSync(paths.env, "utf8");
  assert.deepEqual(parseEnv(before), values);
  const changed = Object.keys(patch).filter(key => patch[key] !== values[key]);
  const after = before.trimEnd() + "\n" + changed.map(key => key + "='" + patch[key] + "'").join("\n") + "\n";
  const parsed = parseEnv(after);
  for (const [key, value] of Object.entries(values)) if (!Object.hasOwn(patch, key)) assert.equal(parsed[key], value);
  if (changed.length) writeFileSync(paths.env, after, { mode: 0o600 });
  loadTestState();
  restartRequired = changed.length > 0;
}
if (action === "publish") {
  assert.deepEqual(JSON.parse(values.AI_CENTER_PRIVATE_AGENT_CODES), plan.codes);
  assert.deepEqual(JSON.parse(values.AI_CENTER_PRIVATE_SNAPSHOT_HASHES), plan.hashes);
  const api = await adminApi();
  const current = await api("/admin/ai/center/configuration");
  if (!isDeepStrictEqual(current.catalog, plan.catalog)) {
    assert.equal(current.version, plan.expectedVersion);
    assert.equal(digest(current.catalog), plan.beforeCatalogHash);
    await api("/admin/ai/center/configuration", "PUT", { expectedVersion: current.version, catalog: plan.catalog });
  }
  assert.deepEqual((await api("/admin/ai/center/configuration")).catalog, plan.catalog);
}
const evidence = { status: "PASS", action, additions: plan.additions, restartRequired, accounting,
  modelRequests: 0, oldSnapshotsPreserved: true, originalBudgetPreserved: true };
writeFileSync(".artifacts/itrade-test/B35/model-configuration-" + action + ".json", JSON.stringify(evidence, null, 2) + "\n", { mode: 0o600 });
console.log(JSON.stringify(evidence));
