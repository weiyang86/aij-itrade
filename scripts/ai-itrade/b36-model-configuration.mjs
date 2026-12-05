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
assert.ok(["plan", "prepare", "publish", "verify"].includes(action));
const require = createRequire(resolve(root, "apps/api/package.json"));
require("ts-node").register({ project: resolve(root, "apps/api/tsconfig.json"), transpileOnly: true });
const { privateAiSnapshotDigest: digest } = require(resolve(root, "apps/api/src/plugins/aij-ai/ai-center-private-agents.ts"));
const { compileAgent } = require(resolve(root, "apps/api/src/plugins/aij-ai/ai-center-provider.ts"));
const { validateAiCatalog } = require(resolve(root, "apps/api/src/plugins/aij-ai/ai-center-policy.ts"));
const opening = JSON.parse(readFileSync(".artifacts/itrade-test/B36/model-opening.json", "utf8"));
const planPath = resolve(directory, "B36-model-plan.json");
const codes = ["itrade-trade-recognition-v2", "itrade-trade-analysis-v2"];
const modelCode = "itrade-trade-document-text";
async function accounting() {
  const { values } = loadTestState();
  assert.equal(values.AI_CENTER_MAX_REQUESTS, "68");
  await withTestDatabase(async database => {
    const { rows: [budget] } = await database.query("SELECT used_nanos::text AS used,limit_nanos::text AS limit FROM ai_evaluation_budget_run WHERE id=$1 AND run_key=$2", [opening.budget.id, opening.budget.runKey]);
    assert.equal(budget.used, opening.budget.usedNanos);
    assert.equal(budget.limit, "1000000000");
    const { rows } = await database.query("SELECT id,status,charged_nanos::text AS \"chargedNanos\" FROM ai_evaluation_budget_reservation WHERE run_id=$1 ORDER BY id", [opening.budget.id]);
    assert.deepEqual(rows, opening.reservations, "No paid call or reservation/history changes in this batch");
    const active = await database.query("SELECT id FROM ai_agent_run WHERE project_id=$1 AND status IN ('queued','running')", [opening.budget.projectId]);
    assert.equal(active.rowCount, 0);
  });
}
await accounting();
const { owner, values } = loadTestState();
if (!existsSync(planPath)) {
  assert.equal(action, "plan");
  const api = await adminApi(), current = await api("/admin/ai/center/configuration");
  await withTestDatabase(async database => {
    const { rows: [stored] } = await database.query("SELECT version,config_value FROM scoped_config WHERE scope='project' AND scope_id=$1 AND plugin_code='aij-ai' AND config_key='ai.center.catalog' AND status='active' AND deleted_at IS NULL", [opening.budget.projectId]);
    assert.equal(stored.version, current.version);
    assert.deepEqual(JSON.parse(stored.config_value), current.catalog);
  });
  const catalog = structuredClone(current.catalog), hashes = JSON.parse(values.AI_CENTER_PRIVATE_SNAPSHOT_HASHES);
  const originalHashes = { ...hashes };
  const source = catalog.models.find(model => model.code === "itrade-marketing-text");
  const provider = catalog.providers.find(row => row.code === source?.providerCode);
  assert.equal(source?.upstreamModel, "deepseek-flash");
  assert.equal(provider?.vendor, "deepseek");
  assert.equal(source.contextTokens, 8192);
  assert.equal(source.maxOutputTokens, 1500);
  assert.ok(!catalog.models.some(model => model.code === modelCode));
  // Official current Flash context is 1M; retain the conservative compiler and use a smaller dedicated 256K bound.
  const model = { ...source, code: modelCode, name: "AI-iTrade trade document text", contextTokens: 262144, maxOutputTokens: 4096, revision: 1 };
  catalog.models.push(model);
  const changes = [];
  for (const code of codes) {
    const agent = catalog.agents.find(row => row.code === code);
    assert.equal(agent.modelCode, source.code);
    assert.equal(hashes[code], digest({ agent, model: source, provider, skills: [] }));
    agent.modelCode = modelCode; agent.revision++;
    hashes[code] = digest({ agent, model, provider, skills: [] });
    const input = { documentType: "other", text: "中".repeat(60000), ...(code.includes("analysis") ? { fieldsJson: "[]" } : {}) };
    const compiled = compileAgent({ agent, model, provider, skills: [] }, input);
    assert.equal(JSON.parse(compiled[1].content).text, input.text);
    changes.push({ code, snapshotHash: hashes[code] });
  }
  assert.equal(catalog.monthlyBudgetNanos, current.catalog.monthlyBudgetNanos);
  assert.equal(catalog.workspaceMonthlyBudgetNanos, current.catalog.workspaceMonthlyBudgetNanos);
  validateAiCatalog(catalog);
  privateJson(planPath, { instanceId: owner.instanceId, projectId: opening.budget.projectId, expectedVersion: current.version,
    beforeCatalogHash: digest(current.catalog), originalCatalog: current.catalog, catalog, originalHashes, hashes,
    privateCodes: JSON.parse(values.AI_CENTER_PRIVATE_AGENT_CODES), changes,
    capacitySource: "https://api-docs.deepseek.com/quick_start/pricing/", preparedAt: new Date().toISOString() }, true);
}
const plan = JSON.parse(readFileSync(planPath, "utf8"));
assert.equal(plan.instanceId, owner.instanceId);
assert.equal(plan.projectId, opening.budget.projectId);
assert.deepEqual(JSON.parse(values.AI_CENTER_PRIVATE_AGENT_CODES), plan.privateCodes);
let restartRequired = false;
if (action === "prepare") {
  const current = JSON.parse(values.AI_CENTER_PRIVATE_SNAPSHOT_HASHES);
  assert.ok(isDeepStrictEqual(current, plan.originalHashes) || isDeepStrictEqual(current, plan.hashes));
  if (!isDeepStrictEqual(current, plan.hashes)) {
    const before = readFileSync(paths.env, "utf8"), after = before.trimEnd() + "\nAI_CENTER_PRIVATE_SNAPSHOT_HASHES='" + JSON.stringify(plan.hashes) + "'\n";
    const parsed = parseEnv(after);
    for (const [key, value] of Object.entries(values)) if (key !== "AI_CENTER_PRIVATE_SNAPSHOT_HASHES") assert.equal(parsed[key], value);
    writeFileSync(paths.env, after, { mode: 0o600 });
    loadTestState(); restartRequired = true;
  }
}
if (["publish", "verify"].includes(action)) {
  assert.deepEqual(JSON.parse(values.AI_CENTER_PRIVATE_SNAPSHOT_HASHES), plan.hashes);
  const api = await adminApi(), current = await api("/admin/ai/center/configuration");
  if (!isDeepStrictEqual(current.catalog, plan.catalog)) {
    assert.equal(action, "publish");
    assert.equal(current.version, plan.expectedVersion);
    assert.equal(digest(current.catalog), plan.beforeCatalogHash);
    await api("/admin/ai/center/configuration", "PUT", { expectedVersion: current.version, catalog: plan.catalog });
  }
  assert.deepEqual((await api("/admin/ai/center/configuration")).catalog, plan.catalog);
}
await accounting();
const receipt = { status: "PASS", action, modelCode, contextTokens: 262144, maxOutputTokens: 4096, changes: plan.changes,
  newModelRequests: 0, oldModelAndSnapshotsPreserved: true, budgetAndRequestCeilingPreserved: true, restartRequired };
writeFileSync(".artifacts/itrade-test/B36/model-configuration-" + action + ".json", JSON.stringify(receipt, null, 2) + "\n", { mode: 0o600 });
console.log(JSON.stringify(receipt));
